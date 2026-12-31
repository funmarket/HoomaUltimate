import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { seedDriverCard } from "./helpers/ride-driver-card.js";
import { expireDueRides } from "../apps/worker/src/rides/ride-expiry.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride HTTP integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "integration-test-token",
});
const db = getDatabaseClient();

async function register(base: string, username: string) {
  const response = await fetch(`${base}/api/public/v1/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    body: JSON.stringify({
      loginUsername: username,
      password: "correct horse battery staple",
      displayUsername: username,
      displayName: username,
    }),
  });
  assert.equal(response.status, 201);
  const cookie = response.headers.get("set-cookie");
  assert.ok(cookie);
  const credential = await db.webCredential.findUniqueOrThrow({
    where: { loginUsername: username },
  });
  return { cookie, userId: credential.userId };
}

function headers(cookie: string) {
  return { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
}

function futureDate(minutesFromNow: number) {
  return new Date(Date.now() + minutesFromNow * 60_000).toISOString();
}

function createRideTestContainer() {
  const container = createContainer(config);
  // These tests exercise Ride auth and persistence, not Redis rate limiting.
  container.apiRateLimiter.consume = async () => ({
    allowed: true,
    limit: 6000,
    remaining: 5999,
    retryAfterSeconds: 60,
  });
  return container;
}

test("Ride HTTP APIs expose public/member flows without leaking private Ride state", async () => {
  const container = createRideTestContainer();
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const createdUserIds: string[] = [];
  let rideOfferId: string | null = null;
  let rideRequestId: string | null = null;

  try {
    const protectedOffer = await fetch(`${base}/api/v1/rides/offers`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({}),
    });
    assert.equal(protectedOffer.status, 401);

    const anonymousLocationSearch = await fetch(`${base}/api/v1/rides/locations/search`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({ query: "Private street address" }),
    });
    assert.equal(anonymousLocationSearch.status, 401);
    const anonymousReverseLookup = await fetch(`${base}/api/v1/rides/locations/reverse`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({ latitude: 36.8, longitude: 10.2 }),
    });
    assert.equal(anonymousReverseLookup.status, 401);

    const suffix = Date.now().toString(36);
    const driver = await register(base, `ride_driver_${suffix}`);
    await seedDriverCard(db, driver.userId);
    const passenger = await register(base, `ride_passenger_${suffix}`);
    const outsider = await register(base, `ride_outsider_${suffix}`);
    const requester = await register(base, `ride_requester_${suffix}`);
    createdUserIds.push(driver.userId, passenger.userId, outsider.userId, requester.userId);

    const invalidLocationSearch = await fetch(`${base}/api/v1/rides/locations/search`, {
      method: "POST",
      headers: headers(driver.cookie),
      body: JSON.stringify({ query: "x".repeat(201) }),
    });
    assert.equal(invalidLocationSearch.status, 400);
    const invalidReverseLookup = await fetch(`${base}/api/v1/rides/locations/reverse`, {
      method: "POST",
      headers: headers(driver.cookie),
      body: JSON.stringify({ latitude: 91, longitude: 10 }),
    });
    assert.equal(invalidReverseLookup.status, 400);

    const createOffer = await fetch(`${base}/api/v1/rides/offers`, {
      method: "POST",
      headers: headers(driver.cookie),
      body: JSON.stringify({
        context: "GENERAL",
        destination: {
          type: "CUSTOM",
          customDestinationLabel: "Stade Olympique de Rades",
          latitude: 36.8,
          longitude: 10.2,
        },
        originAreaLabel: "Lac 2",
        originLocation: { label: "Private driver driveway", latitude: 36.801, longitude: 10.211 },
        departureAt: futureDate(90),
        totalSeats: 1,
        compensationTerms: {
          type: "CASH",
          amountMinor: 10000,
          currency: "TND",
          basis: "PER_SEAT",
        },
        vehicleMake: "Dacia",
        vehicleModel: "Sandero",
        vehicleColor: "White",
        note: "Leaving after work.",
        waypoints: [{ sequence: 0, areaLabel: "Aouina", placeId: null }],
      }),
    });
    assert.equal(createOffer.status, 201);
    const offer = (await createOffer.json()) as {
      id: string;
      driverUserId: string;
      participations: unknown[];
      context: string;
      compensationTerms: unknown;
      customDestinationLocation: unknown;
      originLocation: unknown;
    };
    rideOfferId = offer.id;
    assert.equal(offer.driverUserId, driver.userId);
    assert.equal(offer.context, "GENERAL");
    assert.deepEqual(offer.customDestinationLocation, { latitude: 36.8, longitude: 10.2 });
    assert.deepEqual(offer.originLocation, {
      label: "Private driver driveway",
      latitude: 36.801,
      longitude: 10.211,
    });
    assert.deepEqual(offer.compensationTerms, {
      type: "CASH",
      amountMinor: 10000,
      currency: "TND",
      basis: "PER_SEAT",
    });
    assert.deepEqual(offer.participations, []);
    assert.equal(
      (await db.rideOffer.findUniqueOrThrow({ where: { id: offer.id } })).driverUserId,
      driver.userId,
    );

    const publicOfferList = await fetch(`${base}/api/public/v1/rides/offers?limit=5`);
    assert.equal(publicOfferList.status, 200);
    const publicOffers = (await publicOfferList.json()) as { items: Record<string, unknown>[] };
    const publicOffer = publicOffers.items.find((item) => item.id === offer.id);
    assert.ok(publicOffer);
    assert.equal(publicOffer.context, "GENERAL");
    assert.deepEqual(publicOffer.compensationTerms, {
      type: "CASH",
      amountMinor: 10000,
      currency: "TND",
      basis: "PER_SEAT",
    });
    assert.equal("driverUserId" in publicOffer, false);
    assert.equal("participations" in publicOffer, false);
    assert.equal("meetingPoint" in publicOffer, false);
    assert.equal("customDestinationLocation" in publicOffer, false);
    assert.equal("originLocation" in publicOffer, false);

    const publicOfferDetail = await fetch(`${base}/api/public/v1/rides/offers/${offer.id}`);
    assert.equal(publicOfferDetail.status, 200);
    assert.equal(
      "driverUserId" in ((await publicOfferDetail.json()) as Record<string, unknown>),
      false,
    );

    const publicMapLocation = await fetch(
      `${base}/api/public/v1/rides/offers/${offer.id}/map-location`,
    );
    assert.equal(publicMapLocation.status, 200);
    assert.deepEqual(await publicMapLocation.json(), {
      label: "Stade Olympique de Rades",
      latitude: 36.8,
      longitude: 10.2,
    });

    const matchdayOfferList = await fetch(`${base}/api/public/v1/rides/offers?context=MATCHDAY`);
    assert.equal(matchdayOfferList.status, 200);
    assert.equal(
      ((await matchdayOfferList.json()) as { items: Record<string, unknown>[] }).items.some(
        (item) => item.id === offer.id,
      ),
      false,
    );

    const nonOwnerPatch = await fetch(`${base}/api/v1/rides/offers/${offer.id}`, {
      method: "PATCH",
      headers: headers(passenger.cookie),
      body: JSON.stringify({ originAreaLabel: "Not mine" }),
    });
    assert.equal(nonOwnerPatch.status, 403);
    assert.equal(
      ((await nonOwnerPatch.json()) as { error: { code: string } }).error.code,
      "RIDE_OFFER_MANAGE_FORBIDDEN",
    );

    const legacyJoin = await fetch(`${base}/api/v1/rides/offers/${offer.id}/participations`, {
      method: "POST",
      headers: headers(passenger.cookie),
      body: JSON.stringify({ seatCount: 1 }),
    });
    assert.equal(legacyJoin.status, 409);
    assert.equal(
      ((await legacyJoin.json()) as { error: { code: string } }).error.code,
      "RIDE_OFFER_TERMS_CHANGED",
    );
    const missingVersionReadback = await fetch(
      `${base}/api/v1/rides/offers/${offer.id}/participations/me`,
      { headers: headers(passenger.cookie) },
    );
    assert.equal(missingVersionReadback.status, 404);

    const join = await fetch(`${base}/api/v1/rides/offers/${offer.id}/participations`, {
      method: "POST",
      headers: headers(passenger.cookie),
      body: JSON.stringify({ seatCount: 1, termsVersion: 1 }),
    });
    assert.equal(join.status, 201);
    const participation = (await join.json()) as {
      id: string;
      passengerUserId: string;
      status: string;
    };
    assert.equal(participation.passengerUserId, passenger.userId);
    assert.equal(participation.status, "REQUESTED");
    assert.equal("passenger" in (participation as Record<string, unknown>), false);

    const driverManageAfterJoin = await fetch(`${base}/api/v1/rides/offers/${offer.id}/manage`, {
      headers: headers(driver.cookie),
    });
    assert.equal(driverManageAfterJoin.status, 200);
    const managedOffer = (await driverManageAfterJoin.json()) as {
      participations: {
        id: string;
        passenger: { displayName: string; username: string; photoUrl: string | null } | null;
      }[];
    };
    assert.deepEqual(managedOffer.participations[0]?.passenger, {
      displayName: `ride_passenger_${suffix}`,
      username: `ride_passenger_${suffix}`,
      photoUrl: null,
    });

    const passengerReadbackBeforeAccept = await fetch(
      `${base}/api/v1/rides/offers/${offer.id}/participations/me`,
      { headers: headers(passenger.cookie) },
    );
    assert.equal(passengerReadbackBeforeAccept.status, 200);
    const requestedReadback = (await passengerReadbackBeforeAccept.json()) as {
      id: string;
      status: string;
    };
    assert.equal(requestedReadback.id, participation.id);
    assert.equal(requestedReadback.status, "REQUESTED");

    const outsiderReadback = await fetch(
      `${base}/api/v1/rides/offers/${offer.id}/participations/me`,
      { headers: headers(outsider.cookie) },
    );
    assert.equal(outsiderReadback.status, 404);
    assert.equal(
      ((await outsiderReadback.json()) as { error: { code: string } }).error.code,
      "RIDE_PARTICIPATION_NOT_FOUND",
    );

    const accept = await fetch(
      `${base}/api/v1/rides/offers/${offer.id}/participations/${participation.id}/accept`,
      { method: "POST", headers: headers(driver.cookie) },
    );
    assert.equal(accept.status, 200);
    assert.equal(((await accept.json()) as { status: string }).status, "ACCEPTED");

    const passengerReadbackAfterAccept = await fetch(
      `${base}/api/v1/rides/offers/${offer.id}/participations/me`,
      { headers: headers(passenger.cookie) },
    );
    assert.equal(passengerReadbackAfterAccept.status, 200);
    const acceptedReadback = (await passengerReadbackAfterAccept.json()) as {
      id: string;
      status: string;
    };
    assert.equal(acceptedReadback.id, participation.id);
    assert.equal(acceptedReadback.status, "ACCEPTED");

    const meetingPoint = await fetch(
      `${base}/api/v1/rides/offers/${offer.id}/participations/${participation.id}/meeting-point`,
      {
        method: "PUT",
        headers: headers(driver.cookie),
        body: JSON.stringify({
          label: "Gate 3 beside the blue kiosk",
          latitude: 36.8065,
          longitude: 10.1815,
        }),
      },
    );
    assert.equal(meetingPoint.status, 200);
    assert.equal(
      ((await meetingPoint.json()) as { label: string }).label,
      "Gate 3 beside the blue kiosk",
    );

    const passengerMeetingPoint = await fetch(
      `${base}/api/v1/rides/participations/${acceptedReadback.id}/meeting-point`,
      { headers: headers(passenger.cookie) },
    );
    assert.equal(passengerMeetingPoint.status, 200);
    assert.equal(
      ((await passengerMeetingPoint.json()) as { label: string }).label,
      "Gate 3 beside the blue kiosk",
    );

    const publicMapPreview = await fetch(`${base}/api/public/v1/rides/offers/${offer.id}/map`);
    assert.equal(publicMapPreview.status, 200);
    assert.match(publicMapPreview.headers.get("content-type") ?? "", /image\/svg\+xml/);
    const publicMapPreviewBody = await publicMapPreview.text();
    assert.match(publicMapPreviewBody, /SCHEMATIC PREVIEW/);
    assert.match(publicMapPreviewBody, /Stade Olympique de Rades/);
    assert.equal(publicMapPreviewBody.includes("Gate 3 beside the blue kiosk"), false);
    assert.equal(publicMapPreviewBody.includes("36.8065"), false);

    const passengerMapPreview = await fetch(
      `${base}/api/v1/rides/participations/${acceptedReadback.id}/meeting-point/map`,
      { headers: headers(passenger.cookie) },
    );
    assert.equal(passengerMapPreview.status, 200);
    assert.match(passengerMapPreview.headers.get("content-type") ?? "", /image\/svg\+xml/);
    const passengerMapPreviewBody = await passengerMapPreview.text();
    assert.match(passengerMapPreviewBody, /PRIVATE EXACT PREVIEW/);
    assert.match(passengerMapPreviewBody, /Gate 3 beside the blue kiosk/);
    assert.match(passengerMapPreviewBody, /36.80650/);
    assert.match(passengerMapPreviewBody, /10.18150/);

    const outsiderMeetingPoint = await fetch(
      `${base}/api/v1/rides/participations/${participation.id}/meeting-point`,
      { headers: headers(outsider.cookie) },
    );
    assert.equal(outsiderMeetingPoint.status, 403);

    const passengerOrigin = await fetch(`${base}/api/v1/rides/offers/${offer.id}/origin`, {
      headers: headers(passenger.cookie),
    });
    assert.equal(passengerOrigin.status, 200);
    assert.deepEqual(await passengerOrigin.json(), {
      label: "Private driver driveway",
      latitude: 36.801,
      longitude: 10.211,
    });
    const outsiderOrigin = await fetch(`${base}/api/v1/rides/offers/${offer.id}/origin`, {
      headers: headers(outsider.cookie),
    });
    assert.equal(outsiderOrigin.status, 403);

    const publicAfterMeetingPoint = await fetch(`${base}/api/public/v1/rides/offers/${offer.id}`);
    assert.equal(publicAfterMeetingPoint.status, 200);
    assert.equal(
      JSON.stringify(await publicAfterMeetingPoint.json()).includes("Gate 3 beside the blue kiosk"),
      false,
    );

    const departOffer = await fetch(`${base}/api/v1/rides/offers/${offer.id}/depart`, {
      method: "POST",
      headers: headers(driver.cookie),
    });
    assert.equal(departOffer.status, 200);
    assert.equal(((await departOffer.json()) as { status: string }).status, "DEPARTED");
    const departedPassengerOrigin = await fetch(`${base}/api/v1/rides/offers/${offer.id}/origin`, {
      headers: headers(passenger.cookie),
    });
    assert.equal(departedPassengerOrigin.status, 200);
    const departedMeetingPoint = await fetch(
      `${base}/api/v1/rides/participations/${participation.id}/meeting-point`,
      { headers: headers(passenger.cookie) },
    );
    assert.equal(departedMeetingPoint.status, 200);

    const completeOffer = await fetch(`${base}/api/v1/rides/offers/${offer.id}/complete`, {
      method: "POST",
      headers: headers(driver.cookie),
    });
    assert.equal(completeOffer.status, 200);
    assert.equal(((await completeOffer.json()) as { status: string }).status, "COMPLETED");
    const closedPassengerOrigin = await fetch(`${base}/api/v1/rides/offers/${offer.id}/origin`, {
      headers: headers(passenger.cookie),
    });
    assert.equal(closedPassengerOrigin.status, 403);
    const closedMeetingPoint = await fetch(
      `${base}/api/v1/rides/participations/${participation.id}/meeting-point`,
      { headers: headers(passenger.cookie) },
    );
    assert.equal(closedMeetingPoint.status, 403);
    const publicCompletedOffer = await fetch(`${base}/api/public/v1/rides/offers/${offer.id}`);
    assert.equal(publicCompletedOffer.status, 404);
    const passengerHistory = await fetch(`${base}/api/v1/rides/offers/${offer.id}/history`, {
      headers: headers(passenger.cookie),
    });
    assert.equal(passengerHistory.status, 200);
    const passengerHistoryBody = (await passengerHistory.json()) as Record<string, unknown>;
    assert.equal(passengerHistoryBody.status, "COMPLETED");
    assert.equal("originLocation" in passengerHistoryBody, false);

    const createRequest = await fetch(`${base}/api/v1/rides/requests`, {
      method: "POST",
      headers: headers(requester.cookie),
      body: JSON.stringify({
        context: "MATCHDAY",
        destination: { type: "CUSTOM", customDestinationLabel: "El Menzah Stadium" },
        pickupAreaLabel: "Ariana",
        pickupLocation: { label: "Private pickup address", latitude: 36.852, longitude: 10.191 },
        desiredDepartureAt: futureDate(120),
        passengerCount: 2,
        compensationTerms: { type: "CASH", amountMinor: 8000, currency: "TND" },
        expiresAt: futureDate(60),
        note: "Can leave from the main roundabout.",
      }),
    });
    assert.equal(createRequest.status, 201);
    const rideRequest = (await createRequest.json()) as {
      id: string;
      requesterUserId: string;
      context: string;
      compensationTerms: unknown;
      pickupLocation: unknown;
    };
    rideRequestId = rideRequest.id;
    assert.equal(rideRequest.requesterUserId, requester.userId);
    assert.equal(rideRequest.context, "MATCHDAY");
    assert.deepEqual(rideRequest.pickupLocation, {
      label: "Private pickup address",
      latitude: 36.852,
      longitude: 10.191,
    });
    assert.deepEqual(rideRequest.compensationTerms, {
      type: "CASH",
      amountMinor: 8000,
      currency: "TND",
    });
    assert.equal(
      (await db.rideRequest.findUniqueOrThrow({ where: { id: rideRequest.id } })).requesterUserId,
      requester.userId,
    );

    const publicRequests = await fetch(`${base}/api/public/v1/rides/requests`);
    assert.equal(publicRequests.status, 200);
    const requestItem = (
      (await publicRequests.json()) as { items: Record<string, unknown>[] }
    ).items.find((item) => item.id === rideRequest.id);
    assert.ok(requestItem);
    assert.equal(requestItem.context, "MATCHDAY");
    assert.deepEqual(requestItem.compensationTerms, {
      type: "CASH",
      amountMinor: 8000,
      currency: "TND",
    });
    assert.equal("requesterUserId" in requestItem, false);
    assert.equal("pickupLocation" in requestItem, false);

    const generalRequests = await fetch(`${base}/api/public/v1/rides/requests?context=GENERAL`);
    assert.equal(generalRequests.status, 200);
    assert.equal(
      ((await generalRequests.json()) as { items: Record<string, unknown>[] }).items.some(
        (item) => item.id === rideRequest.id,
      ),
      false,
    );

    const nonOwnerRequestPatch = await fetch(`${base}/api/v1/rides/requests/${rideRequest.id}`, {
      method: "PATCH",
      headers: headers(passenger.cookie),
      body: JSON.stringify({ pickupAreaLabel: "Not mine" }),
    });
    assert.equal(nonOwnerRequestPatch.status, 403);

    const matchRequest = await fetch(`${base}/api/v1/rides/requests/${rideRequest.id}/match`, {
      method: "POST",
      headers: headers(requester.cookie),
    });
    assert.equal(matchRequest.status, 200);
    assert.equal(((await matchRequest.json()) as { status: string }).status, "MATCHED");
    const publicMatchedRequest = await fetch(
      `${base}/api/public/v1/rides/requests/${rideRequest.id}`,
    );
    assert.equal(publicMatchedRequest.status, 404);

    const cancelRequest = await fetch(`${base}/api/v1/rides/requests/${rideRequest.id}/cancel`, {
      method: "POST",
      headers: headers(requester.cookie),
    });
    assert.equal(cancelRequest.status, 200);
    assert.equal(((await cancelRequest.json()) as { status: string }).status, "CANCELLED");

    const publicCancelledRequest = await fetch(
      `${base}/api/public/v1/rides/requests/${rideRequest.id}`,
    );
    assert.equal(publicCancelledRequest.status, 404);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    if (rideOfferId) {
      await db.rideMeetingPoint.deleteMany({
        where: { participation: { rideOfferId } },
      });
      await db.rideParticipation.deleteMany({ where: { rideOfferId } });
      await db.rideOfferWaypoint.deleteMany({ where: { rideOfferId } });
      await db.rideOffer.deleteMany({ where: { id: rideOfferId } });
    }
    if (rideRequestId) {
      await db.rideRequest.deleteMany({ where: { id: rideRequestId } });
    }
    if (createdUserIds.length > 0) {
      await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  }
});

test("Ride My Rides reconstructs authenticated actor activity without leaking private meeting points", async () => {
  const container = createRideTestContainer();
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const createdUserIds: string[] = [];
  const rideOfferIds: string[] = [];
  const rideRequestIds: string[] = [];

  async function createOffer(
    cookie: string,
    label: string,
    context: "MATCHDAY" | "GENERAL",
    compensationTerms: unknown,
  ) {
    const response = await fetch(`${base}/api/v1/rides/offers`, {
      method: "POST",
      headers: headers(cookie),
      body: JSON.stringify({
        context,
        destination: { type: "CUSTOM", customDestinationLabel: label },
        originAreaLabel: `${label} origin`,
        departureAt: futureDate(90 + rideOfferIds.length),
        totalSeats: 3,
        compensationTerms,
        vehicleMake: null,
        vehicleModel: null,
        vehicleColor: null,
        note: null,
        waypoints: [],
      }),
    });
    assert.equal(response.status, 201);
    const payload = (await response.json()) as { id: string };
    rideOfferIds.push(payload.id);
    return payload;
  }

  async function createRequest(
    cookie: string,
    label: string,
    context: "MATCHDAY" | "GENERAL",
    compensationTerms: unknown,
  ) {
    const response = await fetch(`${base}/api/v1/rides/requests`, {
      method: "POST",
      headers: headers(cookie),
      body: JSON.stringify({
        context,
        destination: { type: "CUSTOM", customDestinationLabel: label },
        pickupAreaLabel: `${label} pickup`,
        desiredDepartureAt: futureDate(180 + rideRequestIds.length),
        passengerCount: 1,
        compensationTerms,
        expiresAt: futureDate(60),
        note: null,
      }),
    });
    assert.equal(response.status, 201);
    const payload = (await response.json()) as { id: string };
    rideRequestIds.push(payload.id);
    return payload;
  }

  try {
    const protectedMine = await fetch(`${base}/api/v1/rides/mine`, {
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
    });
    assert.equal(protectedMine.status, 401);

    const suffix = `mine_${Date.now().toString(36)}`;
    const driverA = await register(base, `ride_driver_a_${suffix}`);
    await seedDriverCard(db, driverA.userId);
    const driverB = await register(base, `ride_driver_b_${suffix}`);
    await seedDriverCard(db, driverB.userId);
    const requesterA = await register(base, `ride_requester_a_${suffix}`);
    const requesterB = await register(base, `ride_requester_b_${suffix}`);
    const passengerA = await register(base, `ride_passenger_a_${suffix}`);
    const passengerB = await register(base, `ride_passenger_b_${suffix}`);
    const passengerC = await register(base, `ride_passenger_c_${suffix}`);
    const passengerD = await register(base, `ride_passenger_d_${suffix}`);
    const outsider = await register(base, `ride_outsider_${suffix}`);
    createdUserIds.push(
      driverA.userId,
      driverB.userId,
      requesterA.userId,
      requesterB.userId,
      passengerA.userId,
      passengerB.userId,
      passengerC.userId,
      passengerD.userId,
      outsider.userId,
    );

    const driverAOffer = await createOffer(driverA.cookie, "Driver A matchday offer", "MATCHDAY", {
      type: "CASH",
      amountMinor: 12000,
      currency: "TND",
      basis: "PER_SEAT",
    });
    const driverASecondOffer = await createOffer(
      driverA.cookie,
      "Driver A general offer",
      "GENERAL",
      {
        type: "FREE",
      },
    );
    const driverBOffer = await createOffer(
      driverB.cookie,
      "Driver B private destination",
      "GENERAL",
      {
        type: "FREE",
      },
    );
    const requesterARequest = await createRequest(
      requesterA.cookie,
      "Requester A matchday",
      "MATCHDAY",
      {
        type: "CASH",
        amountMinor: 8000,
        currency: "TND",
      },
    );
    const requesterBRequest = await createRequest(
      requesterB.cookie,
      "Requester B general",
      "GENERAL",
      {
        type: "FREE",
      },
    );

    async function requestParticipation(cookie: string, offerId: string) {
      const response = await fetch(`${base}/api/v1/rides/offers/${offerId}/participations`, {
        method: "POST",
        headers: headers(cookie),
        body: JSON.stringify({ seatCount: 1, termsVersion: 1 }),
      });
      assert.equal(response.status, 201);
      return (await response.json()) as { id: string };
    }

    const driverAOfferParticipations = await Promise.all([
      requestParticipation(passengerB.cookie, driverAOffer.id),
      requestParticipation(passengerC.cookie, driverAOffer.id),
      requestParticipation(passengerD.cookie, driverAOffer.id),
    ]);

    const participationResponse = await fetch(
      `${base}/api/v1/rides/offers/${driverBOffer.id}/participations`,
      {
        method: "POST",
        headers: headers(passengerA.cookie),
        body: JSON.stringify({ seatCount: 1, termsVersion: 1 }),
      },
    );
    assert.equal(participationResponse.status, 201);
    const participation = (await participationResponse.json()) as { id: string };

    const acceptParticipation = await fetch(
      `${base}/api/v1/rides/offers/${driverBOffer.id}/participations/${participation.id}/accept`,
      { method: "POST", headers: headers(driverB.cookie) },
    );
    assert.equal(acceptParticipation.status, 200);

    const privateMeetingPoint = await fetch(
      `${base}/api/v1/rides/offers/${driverBOffer.id}/participations/${participation.id}/meeting-point`,
      {
        method: "PUT",
        headers: headers(driverB.cookie),
        body: JSON.stringify({ label: "Secret Gate 9", latitude: 36.8065, longitude: 10.1815 }),
      },
    );
    assert.equal(privateMeetingPoint.status, 200);

    const driverMine = await fetch(`${base}/api/v1/rides/mine`, {
      headers: headers(driverA.cookie),
    });
    assert.equal(driverMine.status, 200);
    const driverMinePayload = (await driverMine.json()) as {
      offers: {
        items: Array<{
          id: string;
          context: string;
          compensationTerms: unknown;
          participationCount: number;
        }>;
      };
      requests: { items: Array<{ id: string }> };
      participations: { items: Array<{ id: string }> };
    };
    assert.deepEqual(
      driverMinePayload.offers.items.map((offer) => offer.id).sort(),
      [driverAOffer.id, driverASecondOffer.id].sort(),
    );
    assert.equal(
      driverMinePayload.offers.items.some((offer) => offer.id === driverBOffer.id),
      false,
    );
    assert.equal(driverMinePayload.requests.items.length, 0);
    assert.equal(driverMinePayload.participations.items.length, 0);
    assert.equal(
      driverMinePayload.offers.items.some(
        (offer) =>
          offer.context === "MATCHDAY" &&
          JSON.stringify(offer.compensationTerms) ===
            JSON.stringify({
              type: "CASH",
              amountMinor: 12000,
              currency: "TND",
              basis: "PER_SEAT",
            }),
      ),
      true,
    );

    const driverAOfferSummary = driverMinePayload.offers.items.find(
      (offer) => offer.id === driverAOffer.id,
    );
    assert.ok(driverAOfferSummary);
    assert.equal(driverAOfferSummary.participationCount, driverAOfferParticipations.length);
    assert.equal("participations" in driverAOfferSummary, false);
    assert.equal("passengerUserId" in driverAOfferSummary, false);
    assert.equal("passenger" in driverAOfferSummary, false);

    const driverAManage = await fetch(`${base}/api/v1/rides/offers/${driverAOffer.id}/manage`, {
      headers: headers(driverA.cookie),
    });
    assert.equal(driverAManage.status, 200);
    const driverAManagePayload = (await driverAManage.json()) as {
      participations: Array<{ id: string; passengerUserId: string; passenger?: unknown }>;
    };
    assert.deepEqual(
      driverAManagePayload.participations.map((item) => item.id).sort(),
      driverAOfferParticipations.map((item) => item.id).sort(),
    );
    assert.equal("passengerUserId" in driverAManagePayload.participations[0], true);

    const limitedDriverMine = await fetch(`${base}/api/v1/rides/mine?limit=1`, {
      headers: headers(driverA.cookie),
    });
    assert.equal(limitedDriverMine.status, 200);
    const limitedPayload = (await limitedDriverMine.json()) as {
      offers: { items: unknown[]; nextCursor: string | null };
    };
    assert.equal(limitedPayload.offers.items.length, 1);
    assert.ok(limitedPayload.offers.nextCursor);

    const requesterMine = await fetch(`${base}/api/v1/rides/mine`, {
      headers: headers(requesterA.cookie),
    });
    assert.equal(requesterMine.status, 200);
    const requesterMinePayload = (await requesterMine.json()) as {
      requests: { items: Array<{ id: string; context: string; compensationTerms: unknown }> };
    };
    assert.deepEqual(
      requesterMinePayload.requests.items.map((request) => request.id),
      [requesterARequest.id],
    );
    assert.equal(
      requesterMinePayload.requests.items.some((request) => request.id === requesterBRequest.id),
      false,
    );
    assert.equal(requesterMinePayload.requests.items[0]?.context, "MATCHDAY");
    assert.deepEqual(requesterMinePayload.requests.items[0]?.compensationTerms, {
      type: "CASH",
      amountMinor: 8000,
      currency: "TND",
    });

    const passengerMine = await fetch(`${base}/api/v1/rides/mine`, {
      headers: headers(passengerA.cookie),
    });
    assert.equal(passengerMine.status, 200);
    const passengerMinePayload = (await passengerMine.json()) as {
      participations: {
        items: Array<{ id: string; status: string; offer: { id: string; context: string } }>;
      };
    };
    assert.deepEqual(
      passengerMinePayload.participations.items.map((item) => item.id),
      [participation.id],
    );
    assert.equal(passengerMinePayload.participations.items[0]?.status, "ACCEPTED");
    assert.equal(passengerMinePayload.participations.items[0]?.offer.id, driverBOffer.id);
    assert.equal(passengerMinePayload.participations.items[0]?.offer.context, "GENERAL");
    assert.equal(JSON.stringify(passengerMinePayload).includes("Secret Gate 9"), false);
    assert.equal(JSON.stringify(passengerMinePayload).includes("latitude"), false);
    assert.equal(JSON.stringify(passengerMinePayload).includes("longitude"), false);

    const outsiderMine = await fetch(`${base}/api/v1/rides/mine`, {
      headers: headers(outsider.cookie),
    });
    assert.equal(outsiderMine.status, 200);
    assert.deepEqual(await outsiderMine.json(), {
      offers: { items: [], nextCursor: null },
      requests: { items: [], nextCursor: null },
      participations: { items: [], nextCursor: null },
    });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    for (const rideOfferId of rideOfferIds) {
      await db.rideMeetingPoint.deleteMany({
        where: { participation: { rideOfferId } },
      });
      await db.rideParticipation.deleteMany({ where: { rideOfferId } });
      await db.rideOfferWaypoint.deleteMany({ where: { rideOfferId } });
      await db.rideOffer.deleteMany({ where: { id: rideOfferId } });
    }
    for (const rideRequestId of rideRequestIds) {
      await db.rideRequest.deleteMany({ where: { id: rideRequestId } });
    }
    if (createdUserIds.length > 0) {
      await db.webSession.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.webCredential.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.telegramIdentity.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.userPresentation.deleteMany({ where: { userId: { in: createdUserIds } } });
      await db.user.deleteMany({ where: { id: { in: createdUserIds } } });
    }
  }
});

test("Ride endpoint policy is enforced on the HTTP API and immutable on edit", async () => {
  const container = createRideTestContainer();
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const requester = await register(base, `policy${Date.now().toString(36)}`);
  const pickupPoint = { label: "Ma position", latitude: 36.852, longitude: 10.191 };

  const createBody = (overrides: Record<string, unknown>) => ({
    destination: { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: futureDate(120),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    expiresAt: futureDate(60),
    note: null,
    ...overrides,
  });

  try {
    // Each bypass is refused with its own code and leaves no ride behind.
    const bypasses: ReadonlyArray<readonly [string, Record<string, unknown>, string]> = [
      [
        "HOOMA destination on a custom stadium",
        { context: "GENERAL", endpointPolicy: "HOOMA_PLACE_DESTINATION" },
        "RIDE_HOOMA_PLACE_DESTINATION_NOT_ELIGIBLE",
      ],
      [
        "HOOMA pickup from a device point",
        { context: "GENERAL", endpointPolicy: "HOOMA_PLACE_PICKUP", pickupLocation: pickupPoint },
        "RIDE_HOOMA_PLACE_PICKUP_NOT_ELIGIBLE",
      ],
      [
        "Pick Me Up without a device point",
        { context: "GENERAL", endpointPolicy: "CURRENT_LOCATION_PICKUP" },
        "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED",
      ],
      [
        "Pick Me Up on a Match Day context",
        {
          context: "MATCHDAY",
          endpointPolicy: "CURRENT_LOCATION_PICKUP",
          pickupLocation: pickupPoint,
        },
        "RIDE_ENDPOINT_POLICY_CONTEXT_REQUIRED",
      ],
      [
        "Pick Me Up combined with a Match Day leg",
        {
          context: "MATCHDAY",
          matchDayLeg: "TO_GAME",
          endpointPolicy: "CURRENT_LOCATION_PICKUP",
          pickupLocation: pickupPoint,
        },
        "RIDE_JOURNEY_CONFLICT",
      ],
    ];
    for (const [label, overrides, code] of bypasses) {
      const response = await fetch(`${base}/api/v1/rides/requests`, {
        method: "POST",
        headers: headers(requester.cookie),
        body: JSON.stringify(createBody(overrides)),
      });
      const payload = (await response.json()) as { error?: { code?: string } };
      assert.equal(response.status, 400, label);
      assert.equal(payload.error?.code, code, label);
    }
    assert.equal(
      await db.rideRequest.count({ where: { requesterUserId: requester.userId } }),
      0,
      "a refused bypass must not persist a ride",
    );

    const created = await fetch(`${base}/api/v1/rides/requests`, {
      method: "POST",
      headers: headers(requester.cookie),
      body: JSON.stringify(
        createBody({
          context: "GENERAL",
          endpointPolicy: "CURRENT_LOCATION_PICKUP",
          pickupLocation: pickupPoint,
        }),
      ),
    });
    assert.equal(created.status, 201);
    const ride = (await created.json()) as { id: string; endpointPolicy: string | null };
    assert.equal(ride.endpointPolicy, "CURRENT_LOCATION_PICKUP");
    const stored = await db.rideRequest.findUniqueOrThrow({ where: { id: ride.id } });
    assert.equal(stored.endpointPolicy, "CURRENT_LOCATION_PICKUP");
    assert.equal(stored.matchDayLeg, null);

    // The policy is immutable: it cannot be sent, restated, moved to another context or removed.
    const policyEdit = await fetch(`${base}/api/v1/rides/requests/${ride.id}`, {
      method: "PATCH",
      headers: headers(requester.cookie),
      body: JSON.stringify({ endpointPolicy: null }),
    });
    assert.equal(policyEdit.status, 400);
    const contextEdit = await fetch(`${base}/api/v1/rides/requests/${ride.id}`, {
      method: "PATCH",
      headers: headers(requester.cookie),
      body: JSON.stringify({ context: "MATCHDAY" }),
    });
    assert.equal(contextEdit.status, 409);
    assert.equal(
      ((await contextEdit.json()) as { error?: { code?: string } }).error?.code,
      "RIDE_ENDPOINT_POLICY_IMMUTABLE",
    );

    // An unrelated edit keeps the stored device point.
    const noteEdit = await fetch(`${base}/api/v1/rides/requests/${ride.id}`, {
      method: "PATCH",
      headers: headers(requester.cookie),
      body: JSON.stringify({ note: "Ask at the gate" }),
    });
    assert.equal(noteEdit.status, 200, await noteEdit.clone().text());
    const afterNote = await db.rideRequest.findUniqueOrThrow({ where: { id: ride.id } });
    assert.equal(afterNote.pickupLatitude?.toNumber(), pickupPoint.latitude);
    assert.equal(afterNote.pickupLongitude?.toNumber(), pickupPoint.longitude);
    assert.equal(afterNote.endpointPolicy, "CURRENT_LOCATION_PICKUP");

    // An explicit replacement with a fresh point is the only way to change the stored pickup.
    const replaced = await fetch(`${base}/api/v1/rides/requests/${ride.id}`, {
      method: "PATCH",
      headers: headers(requester.cookie),
      body: JSON.stringify({
        pickupLocation: { label: "Nouvelle position", latitude: 36.861, longitude: 10.2 },
      }),
    });
    assert.equal(replaced.status, 200);
    const afterReplace = await db.rideRequest.findUniqueOrThrow({ where: { id: ride.id } });
    assert.equal(afterReplace.pickupLatitude?.toNumber(), 36.861);
    assert.equal(afterReplace.endpointPolicy, "CURRENT_LOCATION_PICKUP");

    await db.rideRequest.deleteMany({ where: { requesterUserId: requester.userId } });
  } finally {
    server.close();
    await db.webSession.deleteMany({ where: { userId: requester.userId } });
    await db.webCredential.deleteMany({ where: { userId: requester.userId } });
    await db.userPresentation.deleteMany({ where: { userId: requester.userId } });
    await db.user.deleteMany({ where: { id: requester.userId } });
  }
});

test("shared geolocation retains member authorization, Ride compatibility and owning venue writes", async () => {
  const container = createRideTestContainer();
  const calls: string[] = [];
  const point = { label: "Public venue gate", latitude: 36.8, longitude: 10.17 };
  container.locationProvider.searchLocations = async (query) => {
    calls.push(query);
    if (query === "Unavailable") throw new Error("Not a public provider diagnostic");
    return query === "Empty" ? [] : [point];
  };
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const users: string[] = [];
  const venueIds: string[] = [];
  const suffix = Date.now().toString(36);
  try {
    const endpoint = "/api/v1/geolocation/search";
    const send = (path: string, body: unknown, cookie = "", method = "POST") =>
      fetch(base + path, { method, headers: headers(cookie), body: JSON.stringify(body) });
    assert.equal((await send(endpoint, { query: "Public venue" })).status, 401);
    const owner = await register(base, `geo-owner-${suffix}`);
    await seedDriverCard(db, owner.userId);
    const other = await register(base, `geo-other-${suffix}`);
    await seedDriverCard(db, other.userId);
    users.push(owner.userId, other.userId);
    const result = await send(endpoint, { query: " Public venue " }, owner.cookie);
    assert.equal(result.status, 200);
    assert.match(result.headers.get("cache-control") ?? "", /private, no-store/);
    assert.deepEqual(await result.json(), [point]);
    const legacy = await send(
      "/api/v1/rides/locations/search",
      { query: "Public venue" },
      owner.cookie,
    );
    assert.equal(legacy.status, 200);
    assert.deepEqual(await legacy.json(), [point]);
    assert.deepEqual(calls, ["Public venue", "Public venue"]);
    const invalid = await send(endpoint, { query: "", latitude: 1, longitude: 2 }, owner.cookie);
    assert.equal(invalid.status, 400);
    assert.deepEqual(calls, ["Public venue", "Public venue"]);
    assert.deepEqual(await (await send(endpoint, { query: "Empty" }, owner.cookie)).json(), []);
    const failure = await send(endpoint, { query: "Unavailable" }, owner.cookie);
    assert.equal(failure.status, 503);
    assert.match(failure.headers.get("cache-control") ?? "", /private, no-store/);
    assert.equal((await failure.json()).error.code, "GEOLOCATION_UNAVAILABLE");

    for (const isPitch of [false, true]) {
      const name = (isPitch ? "Pitch fixture " : "Place fixture ") + suffix;
      const venue = {
        name,
        address: point.label,
        latitude: point.latitude,
        longitude: point.longitude,
      };
      const created = await send(
        isPitch ? "/api/v1/pitch/suggestions" : "/api/v1/places",
        isPitch ? { place: { ...venue, phone: "+21620000000" } } : venue,
        owner.cookie,
      );
      assert.equal(created.status, 201, await created.clone().text());
      const { place, status } = await created.json();
      venueIds.push(place.id);
      assert.equal(status, "PENDING");
      assert.deepEqual(
        [place.address, place.latitude, place.longitude],
        [point.label, 36.8, 10.17],
      );

      // Fixture moderation only. The listing edit remains subject to real authorization.
      await db.place.update({ where: { id: place.id }, data: { moderationStatus: "APPROVED" } });
      if (isPitch) {
        await db.placeCapability.updateMany({
          where: { placeId: place.id, kind: "PITCH" },
          data: { status: "APPROVED" },
        });
      } else {
        await db.placeOwnership.create({
          data: {
            placeId: place.id,
            userId: owner.userId,
            verifiedByUserId: other.userId,
          },
        });
      }
      const path = `/api/v1/places/${place.id}${isPitch ? "/pitch-listing" : ""}`;
      const update = { address: "Corrected venue gate", latitude: 0, longitude: 0 };
      assert.equal((await send(path, update, other.cookie, "PATCH")).status, 403);
      const save = await send(path, update, owner.cookie, "PATCH");
      assert.equal(save.status, 200, await save.clone().text());
      const row = await db.place.findUniqueOrThrow({ where: { id: place.id } });
      assert.deepEqual(
        [row.address, Number(row.latitude), Number(row.longitude)],
        ["Corrected venue gate", 0, 0],
      );

      const publicRead = await fetch(
        base + `/api/public/v1/${isPitch ? "pitch" : "places"}/${place.id}`,
      );
      assert.equal(publicRead.status, 200, await publicRead.clone().text());
      const payload = await publicRead.json();
      const publicVenue = isPitch ? payload.place : payload;
      assert.deepEqual(
        [publicVenue.address, publicVenue.latitude, publicVenue.longitude],
        ["Corrected venue gate", 0, 0],
      );
    }
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.place.deleteMany({ where: { id: { in: venueIds } } });
    await db.webSession.deleteMany({ where: { userId: { in: users } } });
    await db.webCredential.deleteMany({ where: { userId: { in: users } } });
    await db.userPresentation.deleteMany({ where: { userId: { in: users } } });
    await db.user.deleteMany({ where: { id: { in: users } } });
  }
});

test("a manual pickup's exact point stays private on public, Community and owner responses", async () => {
  const container = createRideTestContainer();
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = Date.now().toString(36);
  const owner = await register(base, `pickup-owner-${suffix}`);
  await seedDriverCard(db, owner.userId);
  const member = await register(base, `pickup-member-${suffix}`);
  const outsider = await register(base, `pickup-outsider-${suffix}`);
  const exact = { label: "Stade Olympique, Gate 4", latitude: 36.8065, longitude: 10.1815 };
  const publicArea = "Rades public area";
  const community = await db.community.create({
    data: {
      slug: `pickup-privacy-${suffix}`,
      name: "Pickup privacy Community",
      visibility: "PRIVATE",
      status: "ACTIVE",
      createdByUserId: owner.userId,
      joinPolicy: "APPROVAL_REQUIRED",
    },
  });
  await db.communityMembership.createMany({
    data: [
      { communityId: community.id, userId: owner.userId, role: "FOUNDER" },
      { communityId: community.id, userId: member.userId, role: "MEMBER" },
    ],
  });
  const created: string[] = [];
  try {
    const create = async (audience: Record<string, unknown>) => {
      const response = await fetch(`${base}/api/v1/rides/requests`, {
        method: "POST",
        headers: headers(owner.cookie),
        body: JSON.stringify({
          context: "GENERAL",
          destination: { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" },
          pickupAreaLabel: publicArea,
          pickupLocation: exact,
          desiredDepartureAt: futureDate(120),
          passengerCount: 1,
          compensationTerms: { type: "FREE" },
          expiresAt: futureDate(60),
          note: null,
          audience,
        }),
      });
      assert.equal(response.status, 201, await response.clone().text());
      const ride = (await response.json()) as { id: string };
      created.push(ride.id);
      return ride.id;
    };
    const globalId = await create({ scope: "GLOBAL" });
    const communityId = await create({
      scope: "COMMUNITY",
      selection: "ONE",
      communityId: community.id,
    });

    const exactForms = [exact.label, String(exact.latitude), String(exact.longitude)];
    const assertNoExactPickup = (text: string, surface: string) => {
      assert.doesNotMatch(text, /"pickupLocation"/, `${surface} exposes no private point`);
      for (const value of exactForms)
        assert.equal(text.includes(value), false, `${surface} exposes "${value}"`);
    };

    // Public discovery: the coarse area only.
    const publicList = await fetch(`${base}/api/public/v1/rides/requests?limit=50`);
    const publicText = await publicList.text();
    assert.equal(publicList.status, 200);
    const publicItem = (
      JSON.parse(publicText).items as { id: string; pickupAreaLabel: string }[]
    ).find((item) => item.id === globalId);
    assert.equal(publicItem?.pickupAreaLabel, publicArea);
    assertNoExactPickup(publicText, "public discovery");

    // Community members: the same coarse area, and outsiders are refused the feed entirely.
    const feed = await fetch(`${base}/api/v1/rides/communities/${community.id}/requests`, {
      headers: headers(member.cookie),
    });
    const feedText = await feed.text();
    assert.equal(feed.status, 200);
    const feedItem = (JSON.parse(feedText).items as { id: string; pickupAreaLabel: string }[]).find(
      (item) => item.id === communityId,
    );
    assert.equal(feedItem?.pickupAreaLabel, publicArea);
    assertNoExactPickup(feedText, "Community feed");
    const refused = await fetch(`${base}/api/v1/rides/communities/${community.id}/requests`, {
      headers: headers(outsider.cookie),
    });
    assert.equal(refused.status, 403);

    // The owner reads back the exact authorised point and the same coarse area.
    const manage = await fetch(`${base}/api/v1/rides/requests/${globalId}/manage`, {
      headers: headers(owner.cookie),
    });
    assert.equal(manage.status, 200);
    const readback = (await manage.json()) as {
      pickupAreaLabel: string;
      pickupLocation: typeof exact;
    };
    assert.equal(readback.pickupAreaLabel, publicArea);
    assert.deepEqual(readback.pickupLocation, exact);
  } finally {
    server.close();
    await db.rideRequest.deleteMany({ where: { id: { in: created } } });
    await db.rideRequestCommunityAudience.deleteMany({ where: { communityId: community.id } });
    await db.communityMembership.deleteMany({ where: { communityId: community.id } });
    await db.community.delete({ where: { id: community.id } });
    for (const user of [owner, member, outsider]) {
      await db.webSession.deleteMany({ where: { userId: user.userId } });
      await db.webCredential.deleteMany({ where: { userId: user.userId } });
      await db.userPresentation.deleteMany({ where: { userId: user.userId } });
      await db.user.deleteMany({ where: { id: user.userId } });
    }
  }
});

test("the saved pickup reaches the selected driver only through the owner's live, revocable consent", async () => {
  const container = createRideTestContainer();
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = Date.now().toString(36);
  const owner = await register(base, `share-owner-${suffix}`);
  await seedDriverCard(db, owner.userId);
  const driver = await register(base, `share-driver-${suffix}`);
  await seedDriverCard(db, driver.userId);
  const rival = await register(base, `share-rival-${suffix}`);
  const stranger = await register(base, `share-stranger-${suffix}`);
  const exact = { label: "Stade Olympique, Gate 9", latitude: 36.8065, longitude: 10.1815 };
  const moved = { label: "Rades Station", latitude: 36.7701, longitude: 10.2749 };
  const created: string[] = [];
  const api = (cookie: string, path: string, method = "GET", body?: unknown) =>
    fetch(`${base}/api/v1/rides${path}`, {
      method,
      headers: headers(cookie),
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const createRequest = async () => {
    const response = await api(owner.cookie, "/requests", "POST", {
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" },
      pickupAreaLabel: "Rades public area",
      pickupLocation: exact,
      desiredDepartureAt: futureDate(120),
      passengerCount: 1,
      compensationTerms: { type: "FREE" },
      expiresAt: futureDate(60),
      note: null,
      audience: { scope: "GLOBAL" },
    });
    assert.equal(response.status, 201, await response.clone().text());
    const id = ((await response.json()) as { id: string }).id;
    created.push(id);
    return id;
  };
  const respond = (rideRequestId: string, userId: string) =>
    db.rideRequestDriverResponse.create({
      data: { rideRequestId, driverUserId: userId },
      select: { id: true },
    });
  const driverState = async (rideRequestId: string, cookie = driver.cookie) => {
    const response = await api(cookie, `/requests/${rideRequestId}/responses/me`);
    assert.equal(response.status, 200);
    return (await response.json()) as {
      selectionLive: boolean;
      sharedPickup?: { label: string; latitude: number; longitude: number } | null;
      response: { meetingPointShared: boolean } | null;
    };
  };
  const sharePath = (rideRequestId: string, responseId: string) =>
    `/requests/${rideRequestId}/responses/${responseId}/meeting-point-share`;
  const accept = async (rideRequestId: string, responseId: string) => {
    const response = await api(
      owner.cookie,
      `/requests/${rideRequestId}/responses/${responseId}/accept`,
      "POST",
    );
    assert.equal(response.status, 200, await response.clone().text());
  };
  const pickupAnywhere = (text: string) =>
    [exact.label, String(exact.latitude), String(exact.longitude)].some((v) => text.includes(v));
  try {
    const requestId = await createRequest();
    const chosen = await respond(requestId, driver.userId);
    const rejected = await respond(requestId, rival.userId);

    // Nothing is shared before acceptance, and sharing needs a live selection.
    assert.equal((await api(owner.cookie, sharePath(requestId, chosen.id), "PUT")).status, 409);
    await accept(requestId, chosen.id);
    // Accepting never constitutes consent: the driver sees no pickup.
    const afterAccept = await driverState(requestId);
    assert.equal(afterAccept.selectionLive, true);
    assert.equal(afterAccept.sharedPickup ?? null, null);
    assert.equal(afterAccept.response?.meetingPointShared, false);
    assert.equal(
      (await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: chosen.id } }))
        .meetingPointSharedAt,
      null,
    );

    // Only the owner may share; the driver, a rejected rival and strangers are refused.
    for (const actor of [driver, rival, stranger]) {
      const denied = await api(actor.cookie, sharePath(requestId, chosen.id), "PUT");
      assert.equal(denied.status, 403, "non-owner share");
      assert.equal(pickupAnywhere(await denied.text()), false);
    }
    assert.equal(
      (await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: chosen.id } }))
        .meetingPointSharedAt,
      null,
    );

    // The owner shares: concurrent shares are idempotent and keep one consent time.
    const [first, second] = await Promise.all([
      api(owner.cookie, sharePath(requestId, chosen.id), "PUT"),
      api(owner.cookie, sharePath(requestId, chosen.id), "PUT"),
    ]);
    assert.equal(first.status, 200);
    assert.equal(second.status, 200);
    const consentAt = (
      await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: chosen.id } })
    ).meetingPointSharedAt;
    assert.ok(consentAt);
    // Sharing again later keeps the original consent time rather than renewing it.
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal((await api(owner.cookie, sharePath(requestId, chosen.id), "PUT")).status, 200);
    assert.equal(
      (
        await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: chosen.id } })
      ).meetingPointSharedAt?.getTime(),
      consentAt.getTime(),
    );
    // Only the owner may revoke: the driver, a rejected rival and a stranger are refused and the
    // consent stays exactly as it was.
    for (const actor of [driver, rival, stranger]) {
      const denied = await api(actor.cookie, sharePath(requestId, chosen.id), "DELETE");
      assert.equal(denied.status, 403, "non-owner revoke");
      assert.equal(pickupAnywhere(await denied.text()), false);
    }
    assert.equal(
      (
        await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: chosen.id } })
      ).meetingPointSharedAt?.getTime(),
      consentAt.getTime(),
    );
    assert.equal(pickupAnywhere(await first.text()), false, "share response carries no pickup");
    const live = await driverState(requestId);
    assert.deepEqual(live.sharedPickup, exact);
    assert.equal(live.response?.meetingPointShared, true);

    // Only the selected driver ever reads it: a rival and a stranger get no pickup.
    for (const actor of [rival, stranger]) {
      const state = await driverState(requestId, actor.cookie);
      assert.equal(state.sharedPickup ?? null, null);
    }
    // Public, owner-list and mine-list payloads never carry the pickup.
    const publicRead = await fetch(`${base}/api/public/v1/rides/requests/${requestId}`);
    assert.equal(pickupAnywhere(await publicRead.text()), false, "public Request");
    const ownerList = await api(owner.cookie, `/requests/${requestId}/responses`);
    assert.equal(pickupAnywhere(await ownerList.text()), false, "owner response list");
    const mine = await api(driver.cookie, "/mine/responses");
    assert.equal(pickupAnywhere(await mine.text()), false, "driver response list");

    // Revoke: the driver loses it at once; revoking twice is harmless.
    assert.equal((await api(owner.cookie, sharePath(requestId, chosen.id), "DELETE")).status, 200);
    assert.equal((await api(owner.cookie, sharePath(requestId, chosen.id), "DELETE")).status, 200);
    assert.equal((await driverState(requestId)).sharedPickup ?? null, null);

    // Re-share, then cancelling the Request ends access and clears consent in the same transaction.
    assert.equal((await api(owner.cookie, sharePath(requestId, chosen.id), "PUT")).status, 200);
    assert.deepEqual((await driverState(requestId)).sharedPickup, exact);
    assert.equal((await api(owner.cookie, `/requests/${requestId}/cancel`, "POST")).status, 200);
    const afterCancel = await driverState(requestId);
    assert.equal(afterCancel.selectionLive, false);
    assert.equal(afterCancel.sharedPickup ?? null, null);
    assert.equal(
      (await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: chosen.id } }))
        .meetingPointSharedAt,
      null,
    );
    assert.equal((await api(owner.cookie, sharePath(requestId, chosen.id), "PUT")).status, 409);
    // A rejected rival can never be shared with.
    assert.equal((await api(owner.cookie, sharePath(requestId, rejected.id), "PUT")).status, 409);

    // Completion clears consent too.
    const completedId = await createRequest();
    const completedResponse = await respond(completedId, driver.userId);
    await accept(completedId, completedResponse.id);
    await api(owner.cookie, sharePath(completedId, completedResponse.id), "PUT");
    assert.deepEqual((await driverState(completedId)).sharedPickup, exact);
    assert.equal(
      (await api(owner.cookie, `/requests/${completedId}/complete`, "POST")).status,
      200,
    );
    assert.equal((await driverState(completedId)).sharedPickup ?? null, null);
    assert.equal(
      (
        await db.rideRequestDriverResponse.findUniqueOrThrow({
          where: { id: completedResponse.id },
        })
      ).meetingPointSharedAt,
      null,
    );

    // Changing the saved pickup invalidates any earlier consent. Consent can only exist on a MATCHED
    // Request today, so stage a stale consent on an OPEN one to prove the write path clears it.
    const editId = await createRequest();
    const editResponse = await respond(editId, driver.userId);
    await db.rideRequestDriverResponse.update({
      where: { id: editResponse.id },
      data: { meetingPointSharedAt: new Date() },
    });
    const edit = await api(owner.cookie, `/requests/${editId}`, "PATCH", {
      pickupLocation: moved,
    });
    assert.equal(edit.status, 200, await edit.clone().text());
    assert.equal(
      (await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: editResponse.id } }))
        .meetingPointSharedAt,
      null,
    );

    // Expiry: the Worker leaves a MATCHED Request with an ACCEPTED driver live, so the selection and the
    // owner's consent are unchanged (never a half-expired state); an OPEN Request that expires has no
    // ACCEPTED response and so can hold no consent.
    const expiryId = await createRequest();
    const expiryResponse = await respond(expiryId, driver.userId);
    await accept(expiryId, expiryResponse.id);
    await api(owner.cookie, sharePath(expiryId, expiryResponse.id), "PUT");
    const openExpiryId = await createRequest();
    const openExpiryResponse = await respond(openExpiryId, driver.userId);
    await db.rideRequest.updateMany({
      where: { id: { in: [expiryId, openExpiryId] } },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });
    await expireDueRides(db, new Date());
    const matchedAfter = await db.rideRequest.findUniqueOrThrow({ where: { id: expiryId } });
    assert.equal(matchedAfter.status, "MATCHED");
    assert.deepEqual((await driverState(expiryId)).sharedPickup, exact);
    const openAfter = await db.rideRequest.findUniqueOrThrow({ where: { id: openExpiryId } });
    assert.equal(openAfter.status, "EXPIRED");
    assert.equal(
      (
        await db.rideRequestDriverResponse.findUniqueOrThrow({
          where: { id: openExpiryResponse.id },
        })
      ).meetingPointSharedAt,
      null,
    );
    assert.equal((await driverState(openExpiryId)).sharedPickup ?? null, null);
    // Closing the matched one afterwards still clears consent, expiry or not.
    assert.equal((await api(owner.cookie, `/requests/${expiryId}/cancel`, "POST")).status, 200);
    assert.equal((await driverState(expiryId)).sharedPickup ?? null, null);

    // Concurrent share and cancel serialise on the Request lock: afterwards no consent outlives the
    // selection, whichever won.
    const raceId = await createRequest();
    const raceResponse = await respond(raceId, driver.userId);
    await accept(raceId, raceResponse.id);
    await Promise.all([
      api(owner.cookie, sharePath(raceId, raceResponse.id), "PUT"),
      api(owner.cookie, `/requests/${raceId}/cancel`, "POST"),
    ]);
    const raced = await db.rideRequestDriverResponse.findUniqueOrThrow({
      where: { id: raceResponse.id },
    });
    assert.equal(raced.meetingPointSharedAt, null, "no consent survives a cancelled Request");
    assert.equal((await driverState(raceId)).sharedPickup ?? null, null);
  } finally {
    server.close();
    await db.rideRequest.deleteMany({ where: { id: { in: created } } });
    for (const user of [owner, driver, rival, stranger]) {
      await db.webSession.deleteMany({ where: { userId: user.userId } });
      await db.webCredential.deleteMany({ where: { userId: user.userId } });
      await db.userPresentation.deleteMany({ where: { userId: user.userId } });
      await db.user.deleteMany({ where: { id: user.userId } });
    }
  }
});

test("one member cannot use up the shared address lookup for everyone else", async () => {
  const limited = { ...config, API_RATE_LIMIT_LOCATION_MAX_REQUESTS: 2 };
  const server = createApp(limited, createContainer(limited)).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const userIds: string[] = [];
  try {
    const suffix = Date.now().toString(36);
    const busy = await register(base, `ride_busy_${suffix}`);
    const other = await register(base, `ride_other_${suffix}`);
    await seedDriverCard(db, other.userId);
    userIds.push(busy.userId, other.userId);
    // An empty body is refused before the provider is called, so no lookup leaves this test.
    const lookup = async (cookie: string, path: string) =>
      (
        await fetch(`${base}/api/v1${path}`, {
          method: "POST",
          headers: headers(cookie),
          body: "{}",
        })
      ).status;
    assert.equal(await lookup(busy.cookie, "/rides/locations/search"), 400);
    assert.equal(await lookup(busy.cookie, "/geolocation/reverse"), 400);
    // Both entry points share one allowance, because they share one provider queue.
    assert.equal(await lookup(busy.cookie, "/rides/locations/reverse"), 429);
    assert.equal(await lookup(busy.cookie, "/geolocation/search"), 429);
    assert.equal(await lookup(other.cookie, "/rides/locations/search"), 400);
    const mine = await fetch(`${base}/api/v1/rides/mine`, { headers: headers(busy.cookie) });
    assert.equal(mine.status, 200, "the rest of Drive stays available");
  } finally {
    await db.user.deleteMany({ where: { id: { in: userIds } } });
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("a resent ride publish returns the ride already posted, never a second one", async () => {
  const server = createApp(config, createRideTestContainer()).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = Date.now().toString(36);
  const poster = await register(base, `ride_resend_${suffix}`);
  await seedDriverCard(db, poster.userId);
  const other = await register(base, `ride_resend_other_${suffix}`);
  await seedDriverCard(db, other.userId);
  const destination = { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" };
  const journeys = [
    {
      path: "offers",
      body: {
        context: "GENERAL",
        destination,
        originAreaLabel: "Lac 2",
        departureAt: futureDate(90),
        totalSeats: 2,
        compensationTerms: { type: "FREE" },
      },
      count: (userId: string) => db.rideOffer.count({ where: { driverUserId: userId } }),
    },
    {
      path: "requests",
      body: {
        context: "GENERAL",
        destination,
        pickupAreaLabel: "Lac 2",
        desiredDepartureAt: futureDate(120),
        expiresAt: futureDate(60),
        passengerCount: 1,
        compensationTerms: { type: "FREE" },
        audience: { scope: "GLOBAL" },
      },
      count: (userId: string) => db.rideRequest.count({ where: { requesterUserId: userId } }),
    },
  ];
  try {
    for (const { path, body, count } of journeys) {
      const post = async (cookie: string, payload: Record<string, unknown>) => {
        const response = await fetch(`${base}/api/v1/rides/${path}`, {
          method: "POST",
          headers: headers(cookie),
          body: JSON.stringify(payload),
        });
        return {
          status: response.status,
          body: (await response.json()) as { id?: string; error?: { code: string } },
        };
      };
      const idempotencyKey = crypto.randomUUID();
      const keyed = { ...body, idempotencyKey };

      // Several copies arriving together, then a late retry: one ride, one id.
      const copies = await Promise.all(Array.from({ length: 5 }, () => post(poster.cookie, keyed)));
      copies.push(await post(poster.cookie, keyed));
      assert.deepEqual(
        copies.map((copy) => copy.status),
        copies.map(() => 201),
        path,
      );
      assert.equal(new Set(copies.map((copy) => copy.body.id)).size, 1, path);
      assert.equal(await count(poster.userId), 1, path);

      // The same attempt with different details is refused, so an edit is never silently lost.
      const changed = await post(poster.cookie, { ...keyed, note: "Leaving from the café" });
      assert.equal(changed.status, 409);
      assert.equal(changed.body.error?.code, "RIDE_ALREADY_POSTED");
      assert.equal(await count(poster.userId), 1, path);

      // The key belongs to one member, and a client that sends none still posts normally.
      const theirs = await post(other.cookie, keyed);
      assert.equal(theirs.status, 201);
      assert.notEqual(theirs.body.id, copies[0]?.body.id);
      await post(poster.cookie, body);
      await post(poster.cookie, body);
      assert.equal(await count(poster.userId), 3, path);
    }
  } finally {
    server.close();
    for (const { userId } of [poster, other]) {
      await db.rideOffer.deleteMany({ where: { driverUserId: userId } });
      await db.rideRequest.deleteMany({ where: { requesterUserId: userId } });
      await db.webSession.deleteMany({ where: { userId } });
      await db.webCredential.deleteMany({ where: { userId } });
      await db.userPresentation.deleteMany({ where: { userId } });
      await db.user.deleteMany({ where: { id: userId } });
    }
  }
});

test("Home lists public ride offers and requests for guests", async () => {
  const container = createRideTestContainer();
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  let userId: string | null = null;

  try {
    const member = await register(base, `ride_home_${Date.now().toString(36)}`);
    userId = member.userId;
    await seedDriverCard(db, member.userId);
    const post = async (path: string, body: unknown) => {
      const response = await fetch(`${base}/api/v1/rides/${path}`, {
        method: "POST",
        headers: headers(member.cookie),
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 201);
      return ((await response.json()) as { id: string }).id;
    };
    // Departing within minutes keeps both cards inside the rail's soonest-first cap.
    const destination = { type: "CUSTOM", customDestinationLabel: "Stade de Rades" };
    const offerId = await post("offers", {
      context: "GENERAL",
      destination,
      originAreaLabel: "Lac 2",
      originLocation: { label: "Private driveway", latitude: 36.8, longitude: 10.2 },
      departureAt: futureDate(3),
      totalSeats: 2,
      compensationTerms: { type: "FREE" },
    });
    const requestId = await post("requests", {
      context: "GENERAL",
      destination,
      pickupAreaLabel: "Aouina",
      pickupLocation: { label: "Private corner", latitude: 36.85, longitude: 10.25 },
      desiredDepartureAt: futureDate(3),
      expiresAt: futureDate(30),
      passengerCount: 1,
      compensationTerms: { type: "FREE" },
    });

    const home = await fetch(
      `${base}/api/public/v1/discovery/now?order=soonest&layout=sections&limit=50`,
    );
    assert.equal(home.status, 200);
    const { items } = (await home.json()) as {
      items: { activityType: string; sourceId: string }[];
    };
    const listed = items.map((item) => `${item.activityType}:${item.sourceId}`);
    assert.ok(listed.includes(`RIDE_OFFERED:${offerId}`), "public offer is on Home");
    assert.ok(listed.includes(`RIDE_NEEDED:${requestId}`), "public request is on Home");
  } finally {
    server.close();
    if (userId) {
      await db.rideOffer.deleteMany({ where: { driverUserId: userId } });
      await db.rideRequest.deleteMany({ where: { requesterUserId: userId } });
    }
  }
});
