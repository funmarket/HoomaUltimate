import { createRideRepositories } from "../apps/api/src/modules/rides/ride-repositories.js";
import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { expireDueRides } from "../apps/worker/src/rides/ride-expiry.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride repository integration tests");

const db = getDatabaseClient();
const offerRepository = createRideRepositories(db).offers;
const participationRepository = createRideRepositories(db).participations;
const meetingPointRepository = createRideRepositories(db).meetingPoints;
const requestRepository = createRideRepositories(db).requests;
const responseRepository = createRideRepositories(db).responses;

test("Ride owner can save and reload a confirmed custom destination without exposing it in the public DTO", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 0 });
  try {
    const saved = await offerRepository.update(fixture.offer.id, fixture.driver.id, {
      destination: {
        type: "CUSTOM",
        customDestinationLabel: "Tunis",
        latitude: 36.8,
        longitude: 10.2,
      },
    });
    assert.deepEqual(saved?.customDestinationLocation, { latitude: 36.8, longitude: 10.2 });
    const reloaded = await offerRepository.getForOwner(fixture.offer.id, fixture.driver.id);
    assert.deepEqual(reloaded?.customDestinationLocation, { latitude: 36.8, longitude: 10.2 });
    const publicOffer = await offerRepository.getPublic(fixture.offer.id);
    assert.equal("customDestinationLocation" in (publicOffer as object), false);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("departed and cutoff-past Offers remain history but leave public detail and discovery", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 0 });
  try {
    await db.rideOffer.update({ where: { id: fixture.offer.id }, data: { status: "DEPARTED" } });
    assert.equal(await offerRepository.getPublic(fixture.offer.id), null);
    assert.equal(
      (await offerRepository.getAuthorizedHistory(fixture.offer.id, fixture.driver.id))?.status,
      "DEPARTED",
    );
    assert.equal(
      (await offerRepository.listPublic({ limit: 100 })).items.some(
        (item) => item.id === fixture.offer.id,
      ),
      false,
    );

    await db.rideOffer.update({
      where: { id: fixture.offer.id },
      data: { status: "OPEN", departureAt: new Date(Date.now() - 1000) },
    });
    assert.equal(await offerRepository.getPublic(fixture.offer.id), null);
    assert.equal(
      (await offerRepository.getAuthorizedHistory(fixture.offer.id, fixture.driver.id))?.status,
      "OPEN",
    );
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("departedAt records the first departure once and is never moved by a repeat, completion or historical rows", async () => {
  const fresh = await createRideFixture({ totalSeats: 2, passengerCount: 0 });
  const cancelled = await createRideFixture({ totalSeats: 1, passengerCount: 0 });
  const historical = await createRideFixture({ totalSeats: 1, passengerCount: 0 });
  const departedAtOf = async (rideOfferId: string) =>
    (await db.rideOffer.findUniqueOrThrow({ where: { id: rideOfferId } })).departedAt;
  try {
    assert.equal(await departedAtOf(fresh.offer.id), null);

    const before = Date.now();
    assert.equal(
      (await offerRepository.updateStatus(fresh.offer.id, fresh.driver.id, "DEPARTED"))?.status,
      "DEPARTED",
    );
    const first = await departedAtOf(fresh.offer.id);
    assert.ok(first);
    assert.ok(first.getTime() >= before - 1000 && first.getTime() <= Date.now() + 1000);

    // The transition table accepts from === to, so a repeated request reaches the same code path.
    await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(
      (await offerRepository.updateStatus(fresh.offer.id, fresh.driver.id, "DEPARTED"))?.status,
      "DEPARTED",
    );
    assert.equal((await departedAtOf(fresh.offer.id))?.getTime(), first.getTime());

    assert.equal(
      (await offerRepository.updateStatus(fresh.offer.id, fresh.driver.id, "COMPLETED"))?.status,
      "COMPLETED",
    );
    assert.equal((await departedAtOf(fresh.offer.id))?.getTime(), first.getTime());

    // An Offer that never departed carries no instant.
    await offerRepository.updateStatus(cancelled.offer.id, cancelled.driver.id, "CANCELLED");
    assert.equal(await departedAtOf(cancelled.offer.id), null);

    // A row that departed before the column existed has an unknown instant; touching it must not invent one.
    await db.rideOffer.update({ where: { id: historical.offer.id }, data: { status: "DEPARTED" } });
    await offerRepository.updateStatus(historical.offer.id, historical.driver.id, "DEPARTED");
    assert.equal(await departedAtOf(historical.offer.id), null);
    await offerRepository.updateStatus(historical.offer.id, historical.driver.id, "COMPLETED");
    assert.equal(await departedAtOf(historical.offer.id), null);

    // The database refuses an instant on an Offer that cannot have departed.
    await assert.rejects(
      db.rideOffer.update({
        where: { id: cancelled.offer.id },
        data: { departedAt: new Date() },
      }),
    );
  } finally {
    await cleanupRideFixture(fresh);
    await cleanupRideFixture(cancelled);
    await cleanupRideFixture(historical);
  }
});

test("Pickup confirmation: each party owns one write-once timestamp, only on a live accepted seat", async () => {
  const fixture = await createRideFixture({ totalSeats: 2, passengerCount: 2 });
  const [passenger, other] = [fixture.passengers[0]!, fixture.passengers[1]!];
  const confirm = (actorUserId: string, participationId: string, confirmed: boolean) =>
    participationRepository.setPickupConfirmation({
      rideOfferId: fixture.offer.id,
      participationId,
      actorUserId,
      confirmed,
    });
  try {
    const requested = await participationRepository.requestParticipation(
      fixture.offer.id,
      passenger.id,
      {
        seatCount: 1,
        termsVersion: 1,
      },
    );
    assert.ok(requested);
    // A requested (not yet accepted) seat cannot be picked up.
    assert.equal(await confirm(passenger.id, requested.id, true), null);
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: requested.id,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });

    // Strangers cannot confirm; boarding before departure is allowed for the passenger.
    assert.equal(await confirm(other.id, requested.id, true), null);
    const byPassenger = await confirm(passenger.id, requested.id, true);
    assert.ok(byPassenger?.passengerConfirmedPickupAt);
    assert.equal(byPassenger.driverConfirmedPickupAt, null);

    // A repeat keeps the first instant; the driver's own side is independent and unaffected.
    await new Promise((resolve) => setTimeout(resolve, 25));
    const repeat = await confirm(passenger.id, requested.id, true);
    assert.equal(repeat?.passengerConfirmedPickupAt, byPassenger.passengerConfirmedPickupAt);
    const byDriver = await confirm(fixture.driver.id, requested.id, true);
    assert.ok(byDriver?.driverConfirmedPickupAt);
    assert.equal(byDriver.passengerConfirmedPickupAt, byPassenger.passengerConfirmedPickupAt);

    // Each party clears only its own confirmation; the other side stays.
    const cleared = await confirm(passenger.id, requested.id, false);
    assert.equal(cleared?.passengerConfirmedPickupAt, null);
    assert.equal(cleared?.driverConfirmedPickupAt, byDriver.driverConfirmedPickupAt);
    // Clearing an unset side is a harmless no-op.
    assert.equal(
      (await confirm(passenger.id, requested.id, false))?.passengerConfirmedPickupAt,
      null,
    );

    // Still allowed once departed, and the departure keeps the confirmation.
    await offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "DEPARTED");
    assert.ok((await confirm(passenger.id, requested.id, true))?.passengerConfirmedPickupAt);

    // After departure a boarded passenger can no longer cancel (they end their journey instead); the driver
    // may still remove the seat, which keeps the recorded facts, and no further writes are accepted.
    assert.equal(
      await participationRepository.updateParticipationStatus({
        rideOfferId: fixture.offer.id,
        participationId: requested.id,
        actorUserId: passenger.id,
        status: "CANCELLED",
      }),
      null,
    );
    const cancelled = await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: requested.id,
      actorUserId: fixture.driver.id,
      status: "CANCELLED",
    });
    assert.equal(cancelled?.status, "CANCELLED");
    assert.ok(cancelled?.driverConfirmedPickupAt);
    assert.equal(await confirm(fixture.driver.id, requested.id, false), null);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Ride completion: boarded seats complete, unboarded close as RIDE_ENDED, journeys end individually, outcomes are stable", async () => {
  const fixture = await createRideFixture({ totalSeats: 4, passengerCount: 4 });
  const [own, boarded, unboarded, quitter] = fixture.passengers as [
    (typeof fixture.passengers)[number],
    (typeof fixture.passengers)[number],
    (typeof fixture.passengers)[number],
    (typeof fixture.passengers)[number],
  ];
  const act = (actorUserId: string, participationId: string, status: "COMPLETED" | "CANCELLED") =>
    participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId,
      actorUserId,
      status,
    });
  const seat = async (passengerId: string) => {
    const requested = await participationRepository.requestParticipation(
      fixture.offer.id,
      passengerId,
      {
        seatCount: 1,
        termsVersion: 1,
      },
    );
    assert.ok(requested);
    await act(fixture.driver.id, requested.id, "COMPLETED"); // a driver cannot complete a seat
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: requested.id,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });
    return requested.id;
  };
  const confirm = (actorUserId: string, participationId: string) =>
    participationRepository.setPickupConfirmation({
      rideOfferId: fixture.offer.id,
      participationId,
      actorUserId,
      confirmed: true,
    });
  try {
    const ownId = await seat(own.id);
    const boardedId = await seat(boarded.id);
    const unboardedId = await seat(unboarded.id);
    const quitterId = await seat(quitter.id);
    await confirm(own.id, ownId);
    await confirm(fixture.driver.id, boardedId);
    // Before departure even a boarded seat can be cancelled; the reason records who did it.
    const early = await act(quitter.id, quitterId, "CANCELLED");
    assert.equal(early?.cancelReason, "PASSENGER");

    await offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "DEPARTED");
    // After departure: a boarded passenger cannot cancel but ends their own journey; an unboarded one cannot.
    assert.equal(await act(own.id, ownId, "CANCELLED"), null);
    assert.equal(await act(unboarded.id, unboardedId, "COMPLETED"), null);
    assert.equal(await act(boarded.id, ownId, "COMPLETED"), null); // not their seat
    const ended = await act(own.id, ownId, "COMPLETED");
    assert.equal(ended?.status, "COMPLETED");
    assert.ok(ended?.completedAt);
    assert.ok(ended?.passengerConfirmedPickupAt);
    // A retry is idempotent and keeps the first instant.
    assert.equal((await act(own.id, ownId, "COMPLETED"))?.completedAt, ended.completedAt);

    const done = await offerRepository.updateStatus(
      fixture.offer.id,
      fixture.driver.id,
      "COMPLETED",
    );
    assert.ok(done?.completedAt);
    assert.equal(done.endedEarlyAt, null);
    const byId = new Map(done.participations.map((p) => [p.id, p]));
    assert.equal(byId.get(ownId)?.completedAt, ended.completedAt); // already completed, untouched
    assert.equal(byId.get(boardedId)?.status, "COMPLETED");
    assert.ok(byId.get(boardedId)?.driverConfirmedPickupAt); // facts survive the terminal transition
    assert.equal(byId.get(unboardedId)?.status, "CANCELLED");
    assert.equal(byId.get(unboardedId)?.cancelReason, "RIDE_ENDED");
    assert.equal(byId.get(quitterId)?.cancelReason, "PASSENGER");

    // Stable terminal outcome: neither a repeat nor an early request can change a completed ride.
    const again = await offerRepository.updateStatus(
      fixture.offer.id,
      fixture.driver.id,
      "COMPLETED",
      {
        endedEarly: true,
      },
    );
    assert.equal(again?.completedAt, done.completedAt);
    assert.equal(again?.endedEarlyAt, null);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Early termination is explicit and write-once; a ride without a recorded departure completes every seat as before", async () => {
  const early = await createRideFixture({ totalSeats: 1, passengerCount: 1 });
  const historical = await createRideFixture({ totalSeats: 1, passengerCount: 1 });
  const accept = async (fixture: typeof early) => {
    const requested = await participationRepository.requestParticipation(
      fixture.offer.id,
      fixture.passengers[0]!.id,
      { seatCount: 1, termsVersion: 1 },
    );
    assert.ok(requested);
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: requested.id,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });
    return requested.id;
  };
  try {
    await accept(early);
    await offerRepository.updateStatus(early.offer.id, early.driver.id, "DEPARTED");
    const ended = await offerRepository.updateStatus(early.offer.id, early.driver.id, "COMPLETED", {
      endedEarly: true,
    });
    assert.ok(ended?.endedEarlyAt);
    assert.equal(ended.endedEarlyAt, ended.completedAt);
    // Unboarded seat on a ride with a recorded departure closes neutrally, not as a completion.
    assert.equal(ended.participations[0]?.status, "CANCELLED");
    assert.equal(ended.participations[0]?.cancelReason, "RIDE_ENDED");
    const repeat = await offerRepository.updateStatus(early.offer.id, early.driver.id, "COMPLETED");
    assert.equal(repeat?.endedEarlyAt, ended.endedEarlyAt);

    // History before departures were recorded has no boarding evidence: nothing is inferred or cancelled.
    await accept(historical);
    await offerRepository.updateStatus(historical.offer.id, historical.driver.id, "DEPARTED");
    await db.rideOffer.update({ where: { id: historical.offer.id }, data: { departedAt: null } });
    const legacy = await offerRepository.updateStatus(
      historical.offer.id,
      historical.driver.id,
      "COMPLETED",
    );
    assert.equal(legacy?.participations[0]?.status, "COMPLETED");
    assert.equal(legacy?.participations[0]?.cancelReason, null);
  } finally {
    await cleanupRideFixture(early);
    await cleanupRideFixture(historical);
  }
});

test("Rebooking: a cancelled seat may be requested again, a driver rejection never, and a driver cancel of a pending request is a rejection", async () => {
  const fixture = await createRideFixture({ totalSeats: 2, passengerCount: 3 });
  const [voluntary, removed, rejected] = fixture.passengers as [
    (typeof fixture.passengers)[number],
    (typeof fixture.passengers)[number],
    (typeof fixture.passengers)[number],
  ];
  const book = (passengerId: string, seatCount = 1) =>
    participationRepository.requestParticipation(fixture.offer.id, passengerId, {
      seatCount,
      termsVersion: 1,
    });
  const update = (
    participationId: string,
    actorUserId: string,
    status: "ACCEPTED" | "CANCELLED" | "REJECTED",
  ) =>
    participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId,
      actorUserId,
      status,
    });
  try {
    // Passenger's own cancel of a pending request: the same row reopens as a fresh REQUESTED.
    const first = await book(voluntary.id);
    assert.ok(first);
    assert.equal((await update(first.id, voluntary.id, "CANCELLED"))?.status, "CANCELLED");
    const again = await book(voluntary.id, 2);
    assert.equal(again?.id, first.id);
    assert.equal(again?.status, "REQUESTED");
    assert.equal(again?.seatCount, 2);
    assert.equal(again?.cancelledAt, null);
    // A repeat while live is idempotent and keeps the request.
    assert.equal((await book(voluntary.id))?.seatCount, 2);

    // Driver removes an ACCEPTED seat: pickup facts and the private meeting point are reset on rebooking.
    const seat = await book(removed.id);
    assert.ok(seat);
    assert.equal((await update(seat.id, fixture.driver.id, "ACCEPTED"))?.status, "ACCEPTED");
    await participationRepository.setPickupConfirmation({
      rideOfferId: fixture.offer.id,
      participationId: seat.id,
      actorUserId: removed.id,
      confirmed: true,
    });
    await db.rideMeetingPoint.create({ data: { participationId: seat.id, label: "Old gate" } });
    assert.equal((await update(seat.id, fixture.driver.id, "CANCELLED"))?.status, "CANCELLED");
    const rebooked = await book(removed.id);
    assert.equal(rebooked?.status, "REQUESTED");
    assert.equal(rebooked?.passengerConfirmedPickupAt, null);
    assert.equal(await db.rideMeetingPoint.count({ where: { participationId: seat.id } }), 0);
    // The superseded attempts are preserved (facts only, no location), one per reopen.
    const previous = await db.rideParticipationAttempt.findMany({
      where: { participationId: seat.id },
    });
    assert.equal(previous.length, 1);
    assert.equal(previous[0]?.cancelReason, "DRIVER");
    assert.ok(previous[0]?.passengerConfirmedPickupAt);
    assert.equal(previous[0]?.passengerUserId, removed.id);
    const firstAttempt = await db.rideParticipationAttempt.findMany({
      where: { participationId: first.id },
    });
    assert.equal(firstAttempt.length, 1);
    assert.equal(firstAttempt[0]?.cancelReason, "PASSENGER");
    assert.equal(firstAttempt[0]?.seatCount, 1);

    // Explicit rejection, and a driver "cancel" of a pending request, are final.
    const declined = await book(rejected.id);
    assert.ok(declined);
    assert.equal((await update(declined.id, fixture.driver.id, "REJECTED"))?.status, "REJECTED");
    assert.equal(await book(rejected.id), null);

    await db.rideParticipation.update({
      where: { id: declined.id },
      data: { status: "REQUESTED", respondedAt: null },
    });
    assert.equal((await update(declined.id, fixture.driver.id, "CANCELLED"))?.status, "REJECTED");
    assert.equal(await book(rejected.id), null);

    // Never after departure.
    assert.ok(await offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "DEPARTED"));
    assert.equal(await book(removed.id), null);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Ride request owner retains destination coordinates while public projection omits them", async () => {
  const requester = await db.user.create({ data: {} });
  const request = await requestRepository.create(requester.id, {
    destination: {
      type: "CUSTOM",
      customDestinationLabel: "Tunis",
      latitude: 36.8,
      longitude: 10.2,
    },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: futureDate(90).toISOString(),
    passengerCount: 1,
    expiresAt: futureDate(60).toISOString(),
  });
  try {
    assert.deepEqual(request.customDestinationLocation, { latitude: 36.8, longitude: 10.2 });
    const owner = await requestRepository.getForRequester(request.id, requester.id);
    assert.deepEqual(owner?.customDestinationLocation, { latitude: 36.8, longitude: 10.2 });
    const publicRequest = await requestRepository.getPublic(request.id);
    assert.ok(publicRequest);
    assert.equal("customDestinationLocation" in publicRequest, false);
    assert.equal("latitude" in publicRequest.destination, false);
  } finally {
    await db.rideRequest.deleteMany({ where: { id: request.id } });
    await db.user.deleteMany({ where: { id: requester.id } });
  }
});

test("PostgreSQL rejects incomplete or out-of-range custom destination coordinates", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 0 });
  try {
    await assert.rejects(() =>
      db.rideOffer.update({
        where: { id: fixture.offer.id },
        data: { customDestinationLatitude: 36.8, customDestinationLongitude: null },
      }),
    );
    await assert.rejects(() =>
      db.rideOffer.update({
        where: { id: fixture.offer.id },
        data: { customDestinationLatitude: 91, customDestinationLongitude: 10 },
      }),
    );
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Ride participation acceptance serializes final-seat capacity and cannot overbook", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 2 });

  try {
    const [firstRequest, secondRequest] = await Promise.all([
      participationRepository.requestParticipation(fixture.offer.id, fixture.passengers[0]!.id, {
        seatCount: 1,
        termsVersion: 1,
      }),
      participationRepository.requestParticipation(fixture.offer.id, fixture.passengers[1]!.id, {
        seatCount: 1,
        termsVersion: 1,
      }),
    ]);
    assert.ok(firstRequest);
    assert.ok(secondRequest);

    const attempts = await Promise.allSettled([
      participationRepository.updateParticipationStatus({
        rideOfferId: fixture.offer.id,
        participationId: firstRequest.id,
        actorUserId: fixture.driver.id,
        status: "ACCEPTED",
      }),
      participationRepository.updateParticipationStatus({
        rideOfferId: fixture.offer.id,
        participationId: secondRequest.id,
        actorUserId: fixture.driver.id,
        status: "ACCEPTED",
      }),
    ]);

    assert.equal(attempts.filter((attempt) => attempt.status === "rejected").length, 0);
    const fulfilled = attempts.map((attempt) =>
      attempt.status === "fulfilled" ? attempt.value : null,
    );
    assert.equal(
      fulfilled.filter((participation) => participation?.status === "ACCEPTED").length,
      1,
    );

    const acceptedSeats = await db.rideParticipation.aggregate({
      where: { rideOfferId: fixture.offer.id, status: "ACCEPTED" },
      _sum: { seatCount: true },
      _count: true,
    });
    assert.equal(acceptedSeats._sum.seatCount, 1);
    assert.equal(acceptedSeats._count, 1);

    const storedOffer = await db.rideOffer.findUniqueOrThrow({ where: { id: fixture.offer.id } });
    assert.equal(storedOffer.status, "FULL");

    const publicOffer = await offerRepository.getPublic(fixture.offer.id);
    assert.equal(publicOffer?.availableSeats, 0);

    // Filling the last seat retires the advertisement, not the accepted passenger's Ride.
    const list = await offerRepository.listPublic({ limit: 100 });
    assert.ok(!list.items.some((offer) => offer.id === fixture.offer.id));
    const accepted = fulfilled.find((participation) => participation?.status === "ACCEPTED");
    assert.ok(accepted);
    const history = await offerRepository.getAuthorizedHistory(
      fixture.offer.id,
      accepted.passengerUserId,
    );
    assert.equal(history?.status, "FULL");
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Ride participation request is idempotent per offer/passenger identity", async () => {
  const fixture = await createRideFixture({ totalSeats: 2, passengerCount: 1 });

  try {
    const attempts = await Promise.allSettled([
      participationRepository.requestParticipation(fixture.offer.id, fixture.passengers[0]!.id, {
        seatCount: 1,
        termsVersion: 1,
      }),
      participationRepository.requestParticipation(fixture.offer.id, fixture.passengers[0]!.id, {
        seatCount: 1,
        termsVersion: 1,
      }),
    ]);

    assert.equal(attempts.filter((attempt) => attempt.status === "rejected").length, 0);
    assert.equal(
      await db.rideParticipation.count({
        where: { rideOfferId: fixture.offer.id, passengerUserId: fixture.passengers[0]!.id },
      }),
      1,
    );

    const restored = await participationRepository.getForPassenger(
      fixture.offer.id,
      fixture.passengers[0]!.id,
    );
    assert.equal(restored?.rideOfferId, fixture.offer.id);
    assert.equal(restored?.passengerUserId, fixture.passengers[0]!.id);
    assert.equal("passenger" in (restored as Record<string, unknown>), false);
    assert.equal("passengerPresentation" in (restored as Record<string, unknown>), false);

    const outsider = await participationRepository.getForPassenger(
      fixture.offer.id,
      "missing-user",
    );
    assert.equal(outsider, null);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Ride participation cancellation releases capacity according to policy", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 2 });

  try {
    const firstRequest = await participationRepository.requestParticipation(
      fixture.offer.id,
      fixture.passengers[0]!.id,
      { seatCount: 1, termsVersion: 1 },
    );
    assert.ok(firstRequest);

    const accepted = await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: firstRequest.id,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });
    assert.equal(accepted?.status, "ACCEPTED");
    assert.equal(
      (await db.rideOffer.findUniqueOrThrow({ where: { id: fixture.offer.id } })).status,
      "FULL",
    );

    const cancelled = await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: firstRequest.id,
      actorUserId: fixture.passengers[0]!.id,
      status: "CANCELLED",
    });
    assert.equal(cancelled?.status, "CANCELLED");
    assert.equal(
      (await db.rideOffer.findUniqueOrThrow({ where: { id: fixture.offer.id } })).status,
      "OPEN",
    );

    const secondRequest = await participationRepository.requestParticipation(
      fixture.offer.id,
      fixture.passengers[1]!.id,
      { seatCount: 1, termsVersion: 1 },
    );
    assert.ok(secondRequest);

    const secondAccepted = await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: secondRequest.id,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });
    assert.equal(secondAccepted?.status, "ACCEPTED");

    assert.equal(
      await db.rideParticipation.count({
        where: { rideOfferId: fixture.offer.id, status: "ACCEPTED" },
      }),
      1,
    );
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Ride repository rejects terminal lifecycle rewrites", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 0 });
  const requester = await db.user.create({ data: {} });
  const request = await requestRepository.create(requester.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "Stade Chedly Zouiten" },
    pickupAreaLabel: "Bab Saadoun",
    desiredDepartureAt: futureDate(90).toISOString(),
    passengerCount: 1,
    expiresAt: futureDate(30).toISOString(),
    note: null,
  });

  try {
    await offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "CANCELLED");
    await assert.rejects(
      () => offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "OPEN"),
      /Ride Offer cannot transition from CANCELLED to OPEN/,
    );

    await requestRepository.updateStatus(request.id, requester.id, "CANCELLED");
    await assert.rejects(
      () => requestRepository.updateStatus(request.id, requester.id, "OPEN"),
      /Ride Request cannot transition from CANCELLED to OPEN/,
    );
  } finally {
    await cleanupRideFixture({ ...fixture, extraUserIds: [requester.id] });
    await db.rideRequest.deleteMany({ where: { id: request.id } });
  }
});

test("Ride expiry Worker and owner lifecycle transitions serialize on PostgreSQL", async () => {
  const fixture = await createRideFixture({ totalSeats: 2, passengerCount: 1 });
  const requester = await db.user.create({ data: {} });
  const request = await requestRepository.create(requester.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "Stade Chedly Zouiten" },
    pickupAreaLabel: "Bab Saadoun",
    desiredDepartureAt: futureDate(90).toISOString(),
    passengerCount: 1,
    expiresAt: futureDate(30).toISOString(),
    note: null,
  });

  try {
    const participation = await participationRepository.requestParticipation(
      fixture.offer.id,
      fixture.passengers[0]!.id,
      { seatCount: 1, termsVersion: 1 },
    );
    assert.ok(participation);
    const cutoff = new Date(Date.now() - 1_000);
    await db.rideOffer.update({
      where: { id: fixture.offer.id },
      data: { departureAt: cutoff },
    });
    await db.rideRequest.update({
      where: { id: request.id },
      data: { expiresAt: cutoff },
    });

    const [expiry, offerTransition, requestTransition] = await Promise.allSettled([
      expireDueRides(db, new Date()),
      offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "CANCELLED"),
      requestRepository.updateStatus(request.id, requester.id, "CANCELLED"),
    ]);
    assert.equal(expiry.status, "fulfilled");
    for (const transition of [offerTransition, requestTransition]) {
      if (transition.status === "rejected") {
        assert.match(String(transition.reason), /cannot transition from (EXPIRED|CANCELLED)/i);
      }
    }

    const offer = await db.rideOffer.findUniqueOrThrow({ where: { id: fixture.offer.id } });
    assert.ok(["EXPIRED", "CANCELLED"].includes(offer.status));
    const finalParticipation = await db.rideParticipation.findUniqueOrThrow({
      where: { id: participation.id },
    });
    assert.equal(finalParticipation.status, "CANCELLED");

    const finalRequest = await db.rideRequest.findUniqueOrThrow({ where: { id: request.id } });
    assert.ok(["EXPIRED", "CANCELLED"].includes(finalRequest.status));
  } finally {
    await cleanupRideFixture({ ...fixture, extraUserIds: [requester.id] });
    await db.rideRequest.deleteMany({ where: { id: request.id } });
  }
});

test("Ride meeting points stay private to the driver and accepted passenger", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 2 });

  try {
    const request = await participationRepository.requestParticipation(
      fixture.offer.id,
      fixture.passengers[0]!.id,
      { seatCount: 1, termsVersion: 1 },
    );
    assert.ok(request);

    const accepted = await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: request.id,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });
    assert.equal(accepted?.status, "ACCEPTED");

    const meetingPoint = await meetingPointRepository.upsertForParticipation({
      rideOfferId: fixture.offer.id,
      participationId: request.id,
      driverUserId: fixture.driver.id,
      meetingPoint: {
        label: "Gate 3 beside the blue kiosk",
        latitude: 36.8065,
        longitude: 10.1815,
      },
    });
    assert.ok(meetingPoint);

    const publicOffer = await offerRepository.getPublic(fixture.offer.id);
    assert.ok(publicOffer);
    const publicRecord = publicOffer as unknown as Record<string, unknown>;
    assert.equal("driverUserId" in publicRecord, false);
    assert.equal("participations" in publicRecord, false);
    assert.equal("meetingPoint" in publicRecord, false);
    assert.equal(JSON.stringify(publicRecord).includes("Gate 3 beside the blue kiosk"), false);

    const driverView = await meetingPointRepository.getForAuthorizedViewer({
      participationId: request.id,
      viewerUserId: fixture.driver.id,
    });
    const passengerView = await meetingPointRepository.getForAuthorizedViewer({
      participationId: request.id,
      viewerUserId: fixture.passengers[0]!.id,
    });
    const outsiderView = await meetingPointRepository.getForAuthorizedViewer({
      participationId: request.id,
      viewerUserId: fixture.passengers[1]!.id,
    });

    assert.equal(driverView?.label, meetingPoint.label);
    assert.equal(passengerView?.label, meetingPoint.label);
    assert.equal(outsiderView, null);

    // The private Whistle of this participation follows the same parties and the same liveness rule.
    const pendingOther = await db.rideParticipation.create({
      data: {
        rideOfferId: fixture.offer.id,
        passengerUserId: fixture.passengers[1]!.id,
        seatCount: 1,
      },
    });
    const canUse = (participationId: string, viewerUserId: string) =>
      meetingPointRepository.canUseParticipationCoordination({ participationId, viewerUserId });
    assert.equal(await canUse(request.id, fixture.driver.id), true);
    assert.equal(await canUse(request.id, fixture.passengers[0]!.id), true);
    assert.equal(await canUse(request.id, fixture.passengers[1]!.id), false);
    assert.equal(await canUse(pendingOther.id, fixture.driver.id), false);
    assert.equal(await canUse(pendingOther.id, fixture.passengers[1]!.id), false);
    assert.equal(await canUse("missing-participation", fixture.driver.id), false);

    await offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "CANCELLED");
    assert.equal(await canUse(request.id, fixture.driver.id), false);
    assert.equal(await canUse(request.id, fixture.passengers[0]!.id), false);
    for (const viewerUserId of [fixture.driver.id, fixture.passengers[0]!.id]) {
      assert.equal(
        await meetingPointRepository.getForAuthorizedViewer({
          participationId: request.id,
          viewerUserId,
        }),
        null,
      );
    }
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("A meeting point is not readable once its participation is cancelled or its Offer is completed", async () => {
  const fixture = await createRideFixture({ totalSeats: 2, passengerCount: 2 });
  const read = (participationId: string, viewerUserId: string) =>
    meetingPointRepository.getForAuthorizedViewer({ participationId, viewerUserId });

  try {
    const seats: string[] = [];
    for (const passenger of fixture.passengers) {
      const requested = await participationRepository.requestParticipation(
        fixture.offer.id,
        passenger.id,
        {
          seatCount: 1,
          termsVersion: 1,
        },
      );
      assert.ok(requested);
      assert.equal(
        (
          await participationRepository.updateParticipationStatus({
            rideOfferId: fixture.offer.id,
            participationId: requested.id,
            actorUserId: fixture.driver.id,
            status: "ACCEPTED",
          })
        )?.status,
        "ACCEPTED",
      );
      assert.ok(
        await meetingPointRepository.upsertForParticipation({
          rideOfferId: fixture.offer.id,
          participationId: requested.id,
          driverUserId: fixture.driver.id,
          meetingPoint: { label: "Gate 3", latitude: 36.8065, longitude: 10.1815 },
        }),
      );
      seats.push(requested.id);
    }
    const [first, second] = seats as [string, string];
    assert.ok(await read(first, fixture.passengers[0]!.id));
    assert.ok(await read(second, fixture.passengers[1]!.id));

    // Cancelling one seat closes only that participation's point, for both parties.
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: first,
      actorUserId: fixture.passengers[0]!.id,
      status: "CANCELLED",
    });
    assert.equal(await read(first, fixture.driver.id), null);
    assert.equal(await read(first, fixture.passengers[0]!.id), null);
    assert.ok(await read(second, fixture.driver.id));
    assert.equal(await read(second, fixture.passengers[0]!.id), null);

    // Completing the Offer closes the rest.
    await offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "DEPARTED");
    assert.ok(await read(second, fixture.driver.id));
    await offerRepository.updateStatus(fixture.offer.id, fixture.driver.id, "COMPLETED");
    assert.equal(await read(second, fixture.driver.id), null);
    assert.equal(await read(second, fixture.passengers[1]!.id), null);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("Accepted seats keep private coordination past pickup until completion or cancellation, and never block expiry of abandoned Offers", async () => {
  const late = await db.user.create({ data: {} });
  const completeFlow = await createRideFixture({ totalSeats: 1, passengerCount: 2 });
  const cancelFlow = await createRideFixture({ totalSeats: 2, passengerCount: 2 });
  const abandoned = await createRideFixture({ totalSeats: 1, passengerCount: 1 });
  const crowdDriver = await db.user.create({ data: {} });
  const crowdPassenger = await db.user.create({ data: {} });
  const crowdOfferIds: string[] = [];
  const canUse = (participationId: string, viewerUserId: string) =>
    meetingPointRepository.canUseParticipationCoordination({ participationId, viewerUserId });
  const request = async (fixture: RideFixture, passenger: number) => {
    const requested = await participationRepository.requestParticipation(
      fixture.offer.id,
      fixture.passengers[passenger]!.id,
      { seatCount: 1, termsVersion: 1 },
    );
    assert.ok(requested);
    return requested.id;
  };
  const accept = async (fixture: RideFixture, participationId: string) => {
    const accepted = await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });
    assert.equal(accepted?.status, "ACCEPTED");
  };
  const pickupPassed = (...offerIds: string[]) =>
    db.rideOffer.updateMany({
      where: { id: { in: offerIds } },
      data: { departureAt: new Date(Date.now() - 1_000) },
    });

  try {
    // Complete flow: one accepted seat (Offer becomes FULL) and one pending request.
    const pendingId = await request(completeFlow, 1);
    const seatId = await request(completeFlow, 0);
    await accept(completeFlow, seatId);
    // Cancel flow: two accepted seats.
    const firstSeatId = await request(cancelFlow, 0);
    const secondSeatId = await request(cancelFlow, 1);
    await accept(cancelFlow, firstSeatId);
    await accept(cancelFlow, secondSeatId);
    // Abandoned Offer: pending request only, no accepted seat.
    const abandonedPendingId = await request(abandoned, 0);
    // 101 older Offers that each keep an accepted seat: more than one Worker batch (100).
    for (let index = 0; index < 101; index++) {
      const crowdOffer = await offerRepository.create(crowdDriver.id, {
        destination: { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" },
        originAreaLabel: "Lac 2",
        departureAt: futureDate(60).toISOString(),
        totalSeats: 2,
        vehicleMake: "Dacia",
        vehicleModel: "Sandero",
        vehicleColor: "White",
        note: null,
        waypoints: [],
      });
      crowdOfferIds.push(crowdOffer.id);
    }
    await db.rideParticipation.createMany({
      data: crowdOfferIds.map((rideOfferId) => ({
        rideOfferId,
        passengerUserId: crowdPassenger.id,
        seatCount: 1,
        status: "ACCEPTED" as const,
        respondedAt: new Date(),
      })),
    });
    await db.rideOffer.updateMany({
      where: { id: { in: crowdOfferIds } },
      data: { departureAt: new Date(Date.now() - 2 * 60 * 60_000) },
    });

    await pickupPassed(completeFlow.offer.id, cancelFlow.offer.id, abandoned.offer.id);

    // Pickup time closes new bookings and pending decisions...
    assert.equal(
      await participationRepository.requestParticipation(completeFlow.offer.id, late.id, {
        seatCount: 1,
        termsVersion: 1,
      }),
      null,
    );
    assert.equal(
      await participationRepository.updateParticipationStatus({
        rideOfferId: completeFlow.offer.id,
        participationId: pendingId,
        actorUserId: completeFlow.driver.id,
        status: "ACCEPTED",
      }),
      null,
    );

    // ...and the Worker, oldest-first with a batch of 100, still reaches the abandoned Offer.
    const result = await expireDueRides(db, new Date());
    assert.equal(result.expiredOffers, 1);
    const statusOf = async (id: string) =>
      (await db.rideOffer.findUniqueOrThrow({ where: { id } })).status;
    assert.equal(await statusOf(abandoned.offer.id), "EXPIRED");
    assert.equal(
      (await db.rideParticipation.findUniqueOrThrow({ where: { id: abandonedPendingId } })).status,
      "CANCELLED",
    );
    assert.equal(await statusOf(completeFlow.offer.id), "FULL");
    assert.equal(await statusOf(cancelFlow.offer.id), "FULL");
    for (const id of crowdOfferIds.slice(0, 3)) assert.equal(await statusOf(id), "OPEN");
    assert.equal(
      await db.rideOffer.count({ where: { id: { in: crowdOfferIds }, status: "OPEN" } }),
      101,
    );
    // The pending request on a kept Offer is closed, the accepted seat is untouched.
    const pending = await db.rideParticipation.findUniqueOrThrow({ where: { id: pendingId } });
    assert.equal(pending.status, "CANCELLED");
    assert.equal(
      (await db.rideParticipation.findUniqueOrThrow({ where: { id: seatId } })).status,
      "ACCEPTED",
    );

    // The accepted pair keeps the card through pickup; nobody else has it.
    assert.equal(await canUse(seatId, completeFlow.driver.id), true);
    assert.equal(await canUse(seatId, completeFlow.passengers[0]!.id), true);
    assert.equal(await canUse(seatId, completeFlow.passengers[1]!.id), false);
    assert.equal(await canUse(seatId, late.id), false);

    // The driver deliberately confirms departure after pickup time, then completes: access closes.
    assert.equal(
      (
        await offerRepository.updateStatus(
          completeFlow.offer.id,
          completeFlow.driver.id,
          "DEPARTED",
        )
      )?.status,
      "DEPARTED",
    );
    assert.equal(await canUse(seatId, completeFlow.passengers[0]!.id), true);
    assert.equal(
      (
        await offerRepository.updateStatus(
          completeFlow.offer.id,
          completeFlow.driver.id,
          "COMPLETED",
        )
      )?.status,
      "COMPLETED",
    );
    assert.equal(await canUse(seatId, completeFlow.driver.id), false);
    assert.equal(await canUse(seatId, completeFlow.passengers[0]!.id), false);

    // Removing one accepted seat cuts only that passenger; cancelling the Offer cuts the rest.
    assert.equal(await canUse(firstSeatId, cancelFlow.driver.id), true);
    assert.equal(await canUse(secondSeatId, cancelFlow.passengers[1]!.id), true);
    assert.equal(
      (
        await participationRepository.updateParticipationStatus({
          rideOfferId: cancelFlow.offer.id,
          participationId: secondSeatId,
          actorUserId: cancelFlow.driver.id,
          status: "CANCELLED",
        })
      )?.status,
      "CANCELLED",
    );
    assert.equal(await canUse(secondSeatId, cancelFlow.passengers[1]!.id), false);
    assert.equal(await canUse(firstSeatId, cancelFlow.passengers[0]!.id), true);
    assert.ok(
      await offerRepository.updateStatus(cancelFlow.offer.id, cancelFlow.driver.id, "CANCELLED"),
    );
    assert.equal(await canUse(firstSeatId, cancelFlow.driver.id), false);
    assert.equal(await canUse(firstSeatId, cancelFlow.passengers[0]!.id), false);

    // Past pickup time an Offer with no accepted seat cannot be confirmed departed.
    assert.equal(
      await offerRepository.updateStatus(abandoned.offer.id, abandoned.driver.id, "DEPARTED"),
      null,
    );
  } finally {
    await db.rideParticipation.deleteMany({ where: { rideOfferId: { in: crowdOfferIds } } });
    await db.rideOffer.deleteMany({ where: { id: { in: crowdOfferIds } } });
    await db.user.deleteMany({ where: { id: { in: [crowdDriver.id, crowdPassenger.id] } } });
    await cleanupRideFixture({ ...completeFlow, extraUserIds: [late.id] });
    await cleanupRideFixture(cancelFlow);
    await cleanupRideFixture(abandoned);
  }
});

test("Ride request repository persists owner/public state without exposing requester identity", async () => {
  const requester = await db.user.create({ data: {} });
  const request = await requestRepository.create(requester.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "El Menzah Stadium" },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: futureDate(90).toISOString(),
    passengerCount: 2,
    expiresAt: futureDate(30).toISOString(),
    note: "Can leave after work.",
  });

  try {
    const publicList = await requestRepository.listPublic({ limit: 10 });
    assert.ok(publicList.items.some((item) => item.id === request.id));

    const publicRequest = await requestRepository.getPublic(request.id);
    assert.ok(publicRequest);
    const publicRecord = publicRequest as unknown as Record<string, unknown>;
    assert.equal("requesterUserId" in publicRecord, false);

    const ownerRequest = await requestRepository.getForRequester(request.id, requester.id);
    assert.equal(ownerRequest?.requesterUserId, requester.id);

    const updated = await requestRepository.update(request.id, requester.id, {
      pickupAreaLabel: "Ariana Centre",
      passengerCount: 1,
      note: null,
    });
    assert.equal(updated?.pickupAreaLabel, "Ariana Centre");
    assert.equal(updated?.passengerCount, 1);
    assert.equal(updated?.note, null);

    const cancelled = await requestRepository.updateStatus(request.id, requester.id, "CANCELLED");
    assert.equal(cancelled?.status, "CANCELLED");
    assert.equal(await requestRepository.getPublic(request.id), null);
  } finally {
    await db.rideRequest.deleteMany({ where: { id: request.id } });
    await db.user.deleteMany({ where: { id: requester.id } });
  }
});

test("Match Day teams persist, reach every public read, clear, and are stored only as a pair", async () => {
  const requester = await db.user.create({ data: {} });
  const teams = { teamA: "Espérance", teamB: "Club Africain" };
  const input = {
    context: "MATCHDAY" as const,
    matchDayLeg: "TO_GAME" as const,
    destination: {
      type: "CUSTOM" as const,
      customDestinationLabel: "Stade Olympique",
      latitude: 36.8,
      longitude: 10.2,
    },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: futureDate(90).toISOString(),
    passengerCount: 1,
    expiresAt: futureDate(30).toISOString(),
  };
  const request = await requestRepository.create(requester.id, { ...input, teams });
  // A ride stored before teams existed, or sent by a client that has no fields for them.
  const legacy = await requestRepository.create(requester.id, input);

  try {
    assert.deepEqual(request.teams, teams);
    assert.equal(legacy.teams, null);
    const listed = await requestRepository.listPublic({ limit: 50 });
    assert.deepEqual(listed.items.find((item) => item.id === request.id)?.teams, teams);
    assert.equal(listed.items.find((item) => item.id === legacy.id)?.teams, null);
    assert.deepEqual((await requestRepository.getPublic(request.id))?.teams, teams);

    const kept = await requestRepository.update(request.id, requester.id, { note: "Gate 4" });
    assert.deepEqual(kept?.teams, teams);
    const cleared = await requestRepository.update(request.id, requester.id, { teams: null });
    assert.equal(cleared?.teams, null);

    await assert.rejects(
      () => db.rideRequest.update({ where: { id: legacy.id }, data: { teamAName: "Espérance" } }),
      /RideRequest_teams_pair_check/,
    );
  } finally {
    await db.rideRequest.deleteMany({ where: { requesterUserId: requester.id } });
    await db.user.deleteMany({ where: { id: requester.id } });
  }
});

test("Ride repositories persist and expose context and advertised compensation", async () => {
  const driver = await db.user.create({ data: {} });
  const requester = await db.user.create({ data: {} });
  const offer = await offerRepository.create(driver.id, {
    context: "GENERAL",
    destination: { type: "CUSTOM", customDestinationLabel: "Tunis-Carthage Airport" },
    originAreaLabel: "Lac 2",
    departureAt: futureDate(90).toISOString(),
    totalSeats: 2,
    compensationTerms: {
      type: "CASH",
      amountMinor: 10000,
      currency: "TND",
      basis: "PER_SEAT",
    },
    note: null,
  });
  const request = await requestRepository.create(requester.id, {
    context: "MATCHDAY",
    destination: { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" },
    pickupAreaLabel: "Menzah",
    desiredDepartureAt: futureDate(120).toISOString(),
    passengerCount: 2,
    expiresAt: futureDate(60).toISOString(),
    compensationTerms: { type: "CASH", amountMinor: 8000, currency: "TND" },
    note: null,
  });

  try {
    const storedOffer = await db.rideOffer.findUniqueOrThrow({ where: { id: offer.id } });
    assert.equal(storedOffer.context, "GENERAL");
    assert.equal(storedOffer.compensationType, "CASH");
    assert.equal(storedOffer.compensationAmountMinor, 10000);
    assert.equal(storedOffer.compensationCurrency, "TND");
    assert.equal(storedOffer.compensationBasis, "PER_SEAT");

    const publicOffer = await offerRepository.getPublic(offer.id);
    assert.equal(publicOffer?.context, "GENERAL");
    assert.deepEqual(publicOffer?.compensationTerms, {
      type: "CASH",
      amountMinor: 10000,
      currency: "TND",
      basis: "PER_SEAT",
    });

    const generalOffers = await offerRepository.listPublic({ limit: 10, context: "GENERAL" });
    assert.ok(generalOffers.items.some((item) => item.id === offer.id));
    const matchdayOffers = await offerRepository.listPublic({ limit: 10, context: "MATCHDAY" });
    assert.equal(
      matchdayOffers.items.some((item) => item.id === offer.id),
      false,
    );

    const storedRequest = await db.rideRequest.findUniqueOrThrow({ where: { id: request.id } });
    assert.equal(storedRequest.context, "MATCHDAY");
    assert.equal(storedRequest.compensationType, "CASH");
    assert.equal(storedRequest.compensationAmountMinor, 8000);
    assert.equal(storedRequest.compensationCurrency, "TND");
    assert.equal(storedRequest.compensationBasis, null);

    const publicRequest = await requestRepository.getPublic(request.id);
    assert.equal(publicRequest?.context, "MATCHDAY");
    assert.deepEqual(publicRequest?.compensationTerms, {
      type: "CASH",
      amountMinor: 8000,
      currency: "TND",
    });
  } finally {
    await db.rideOfferWaypoint.deleteMany({ where: { rideOfferId: offer.id } });
    await db.rideOffer.deleteMany({ where: { id: offer.id } });
    await db.rideRequest.deleteMany({ where: { id: request.id } });
    await db.user.deleteMany({ where: { id: { in: [driver.id, requester.id] } } });
  }
});

test("Ride cash compensation currency is enforced by PostgreSQL constraints", async () => {
  const suffix = Date.now().toString(36);
  const driver = await db.user.create({ data: {} });
  const requester = await db.user.create({ data: {} });
  const validOfferId = `ride_offer_currency_valid_${suffix}`;
  const invalidOfferId = `ride_offer_currency_invalid_${suffix}`;
  const validRequestId = `ride_request_currency_valid_${suffix}`;
  const invalidRequestId = `ride_request_currency_invalid_${suffix}`;

  try {
    await db.$executeRaw`
      INSERT INTO "RideOffer" (
        "id", "driverUserId", "context", "customDestinationLabel", "originAreaLabel",
        "departureAt", "totalSeats", "compensationType", "compensationAmountMinor",
        "compensationCurrency", "compensationBasis", "status", "createdAt", "updatedAt"
      ) VALUES (
        ${validOfferId}, ${driver.id}, 'GENERAL'::"RideContext", 'Airport', 'Lac 2',
        NOW() + INTERVAL '2 hours', 2, 'CASH'::"RideCompensationType", 10000,
        'TND', 'PER_SEAT'::"RideCompensationBasis", 'OPEN'::"RideOfferStatus", NOW(), NOW()
      )`;
    assert.equal(await db.rideOffer.count({ where: { id: validOfferId } }), 1);

    await assert.rejects(
      () => db.$executeRaw`
        INSERT INTO "RideOffer" (
          "id", "driverUserId", "context", "customDestinationLabel", "originAreaLabel",
          "departureAt", "totalSeats", "compensationType", "compensationAmountMinor",
          "compensationCurrency", "compensationBasis", "status", "createdAt", "updatedAt"
        ) VALUES (
          ${invalidOfferId}, ${driver.id}, 'GENERAL'::"RideContext", 'Airport', 'Lac 2',
          NOW() + INTERVAL '2 hours', 2, 'CASH'::"RideCompensationType", 10000,
          'GBP', 'PER_SEAT'::"RideCompensationBasis", 'OPEN'::"RideOfferStatus", NOW(), NOW()
        )`,
      /RideOffer_compensation_terms_check|check constraint/i,
    );

    await db.$executeRaw`
      INSERT INTO "RideRequest" (
        "id", "requesterUserId", "context", "customDestinationLabel", "pickupAreaLabel",
        "desiredDepartureAt", "passengerCount", "compensationType", "compensationAmountMinor",
        "compensationCurrency", "compensationBasis", "expiresAt", "status", "createdAt", "updatedAt"
      ) VALUES (
        ${validRequestId}, ${requester.id}, 'MATCHDAY'::"RideContext", 'Rades', 'Menzah',
        NOW() + INTERVAL '3 hours', 1, 'CASH'::"RideCompensationType", 8000,
        'TND', NULL, NOW() + INTERVAL '1 hour', 'OPEN'::"RideRequestStatus", NOW(), NOW()
      )`;
    assert.equal(await db.rideRequest.count({ where: { id: validRequestId } }), 1);

    await assert.rejects(
      () => db.$executeRaw`
        INSERT INTO "RideRequest" (
          "id", "requesterUserId", "context", "customDestinationLabel", "pickupAreaLabel",
          "desiredDepartureAt", "passengerCount", "compensationType", "compensationAmountMinor",
          "compensationCurrency", "compensationBasis", "expiresAt", "status", "createdAt", "updatedAt"
        ) VALUES (
          ${invalidRequestId}, ${requester.id}, 'MATCHDAY'::"RideContext", 'Rades', 'Menzah',
          NOW() + INTERVAL '3 hours', 1, 'CASH'::"RideCompensationType", 8000,
          'GBP', NULL, NOW() + INTERVAL '1 hour', 'OPEN'::"RideRequestStatus", NOW(), NOW()
        )`,
      /RideRequest_compensation_terms_check|check constraint/i,
    );
  } finally {
    await db.rideOffer.deleteMany({ where: { id: { in: [validOfferId, invalidOfferId] } } });
    await db.rideRequest.deleteMany({ where: { id: { in: [validRequestId, invalidRequestId] } } });
    await db.user.deleteMany({ where: { id: { in: [driver.id, requester.id] } } });
  }
});

test("Request driver responses: one response per driver and exactly one winner under competing Accepts", async () => {
  const requester = await db.user.create({ data: {} });
  const drivers = await Promise.all([1, 2, 3].map(() => db.user.create({ data: {} })));
  const request = await requestRepository.create(requester.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "El Menzah Stadium" },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: futureDate(90).toISOString(),
    passengerCount: 1,
    expiresAt: futureDate(30).toISOString(),
    note: null,
  });
  try {
    await db.rideRequest.update({
      where: { id: request.id },
      data: { context: "MATCHDAY", matchDayLeg: "TO_GAME" },
    });
    const submitted = await Promise.all(
      drivers.map((driver) =>
        responseRepository.submit({ rideRequestId: request.id, driverUserId: driver.id }),
      ),
    );
    const repeated = await responseRepository.submit({
      rideRequestId: request.id,
      driverUserId: drivers[0].id,
    });
    assert.equal(repeated.id, submitted[0].id);
    assert.equal(
      await db.rideRequestDriverResponse.count({ where: { rideRequestId: request.id } }),
      3,
    );
    await assert.rejects(
      responseRepository.submit({ rideRequestId: request.id, driverUserId: requester.id }),
      { code: "RIDE_REQUEST_RESPONSE_FORBIDDEN" },
    );

    const decisions = await Promise.allSettled(
      submitted.map((response) =>
        responseRepository.decide({
          rideRequestId: request.id,
          responseId: response.id,
          requesterUserId: requester.id,
          decision: "ACCEPTED",
        }),
      ),
    );
    assert.equal(decisions.filter((decision) => decision.status === "fulfilled").length, 1);
    const stored = await db.rideRequestDriverResponse.findMany({
      where: { rideRequestId: request.id },
    });
    assert.equal(stored.filter((response) => response.status === "ACCEPTED").length, 1);
    assert.equal(stored.filter((response) => response.status === "REJECTED").length, 2);
    assert.equal(
      (await requestRepository.getForRequester(request.id, requester.id))?.status,
      "MATCHED",
    );
    const other = submitted.find(
      (response) => response.id !== stored.find((r) => r.status === "ACCEPTED")?.id,
    );
    await assert.rejects(
      responseRepository.decide({
        rideRequestId: request.id,
        responseId: other?.id ?? "",
        requesterUserId: requester.id,
        decision: "ACCEPTED",
      }),
    );
  } finally {
    await db.rideRequestDriverResponse.deleteMany({ where: { rideRequestId: request.id } });
    await db.rideRequest.deleteMany({ where: { id: request.id } });
    await db.user.deleteMany({
      where: { id: { in: [requester.id, ...drivers.map((d) => d.id)] } },
    });
  }
});

test("Active selection reads return a live accepted Ride only to its two participants", async () => {
  const [requester, selected, rejected, unrelated] = await Promise.all(
    [1, 2, 3, 4].map(() => db.user.create({ data: {} })),
  );
  const create = (label: string) =>
    requestRepository.create(requester.id, {
      destination: { type: "CUSTOM", customDestinationLabel: label },
      pickupAreaLabel: "Ariana",
      desiredDepartureAt: futureDate(90).toISOString(),
      passengerCount: 1,
      expiresAt: futureDate(30).toISOString(),
      note: null,
    });
  const ride = await create("El Menzah Stadium");
  // An ordinary Request takes no driver responses: even MATCHED it is not an accepted Ride.
  const ordinary = await create("Carthage");
  const requestIds = [ride.id, ordinary.id];
  const active = { limit: 20, selection: "active" } as const;
  try {
    await db.rideRequest.update({
      where: { id: ride.id },
      data: { context: "MATCHDAY", matchDayLeg: "TO_GAME" },
    });
    await db.rideRequest.update({ where: { id: ordinary.id }, data: { status: "MATCHED" } });
    const [chosen, other] = await Promise.all(
      [selected, rejected].map((driver) =>
        responseRepository.submit({ rideRequestId: ride.id, driverUserId: driver.id }),
      ),
    );

    // Before acceptance nobody has an active Ride, and a pending response is not one.
    assert.deepEqual((await requestRepository.listForRequester(requester.id, active)).items, []);
    assert.deepEqual((await responseRepository.listForDriver(selected.id, active)).items, []);

    await responseRepository.decide({
      rideRequestId: ride.id,
      responseId: chosen.id,
      requesterUserId: requester.id,
      decision: "ACCEPTED",
    });

    const passengerRides = await requestRepository.listForRequester(requester.id, active);
    assert.deepEqual(
      passengerRides.items.map((item) => item.id),
      [ride.id],
    );
    const driverRides = await responseRepository.listForDriver(selected.id, active);
    assert.deepEqual(
      driverRides.items.map((item) => [item.id, item.request.id, item.detailHref]),
      [[chosen.id, ride.id, `/rides/requests/${ride.id}`]],
    );
    // The rejected driver, an unrelated member and the other Request's owner view see nothing.
    for (const outsider of [rejected, unrelated]) {
      assert.deepEqual((await responseRepository.listForDriver(outsider.id, active)).items, []);
      assert.deepEqual((await requestRepository.listForRequester(outsider.id, active)).items, []);
    }
    // The rejected driver keeps their own history, but it is not an active Ride.
    assert.deepEqual(
      (await responseRepository.listForDriver(rejected.id, { limit: 20 })).items.map(
        (item) => item.id,
      ),
      [other.id],
    );
    // Unfiltered history still returns everything for the owner.
    assert.deepEqual(
      (await requestRepository.listForRequester(requester.id, { limit: 20 })).items
        .map((item) => item.id)
        .sort(),
      [...requestIds].sort(),
    );

    // A live selection outlasts the original expiry, so a reopened app still finds it.
    await db.rideRequest.update({
      where: { id: ride.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    assert.equal((await requestRepository.listForRequester(requester.id, active)).items.length, 1);
    assert.equal((await responseRepository.listForDriver(selected.id, active)).items.length, 1);

    await db.rideRequest.update({ where: { id: ride.id }, data: { status: "CANCELLED" } });
    assert.deepEqual((await requestRepository.listForRequester(requester.id, active)).items, []);
    assert.deepEqual((await responseRepository.listForDriver(selected.id, active)).items, []);
  } finally {
    await db.rideRequestDriverResponse.deleteMany({ where: { rideRequestId: { in: requestIds } } });
    await db.rideRequest.deleteMany({ where: { id: { in: requestIds } } });
    await db.user.deleteMany({
      where: { id: { in: [requester.id, selected.id, rejected.id, unrelated.id] } },
    });
  }
});

test("Pick Me Up pickup confirmation: each party owns one write-once timestamp, only while the selection is live", async () => {
  const [requester, selected, rival, stranger] = await Promise.all(
    [1, 2, 3, 4].map(() => db.user.create({ data: {} })),
  );
  const ride = await requestRepository.create(requester.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "El Menzah Stadium" },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: futureDate(90).toISOString(),
    passengerCount: 1,
    expiresAt: futureDate(30).toISOString(),
    note: null,
  });
  const confirm = (responseId: string, actorUserId: string, confirmed: boolean) =>
    responseRepository.setPickupConfirmation({
      rideRequestId: ride.id,
      responseId,
      actorUserId,
      confirmed,
    });
  try {
    await db.rideRequest.update({
      where: { id: ride.id },
      data: { context: "MATCHDAY", matchDayLeg: "TO_GAME" },
    });
    const [chosen, other] = await Promise.all(
      [selected, rival].map((driver) =>
        responseRepository.submit({ rideRequestId: ride.id, driverUserId: driver.id }),
      ),
    );
    // A pending (not yet selected) response cannot be picked up.
    await assert.rejects(() => confirm(chosen.id, selected.id, true), /live selection/);
    await responseRepository.decide({
      rideRequestId: ride.id,
      responseId: chosen.id,
      requesterUserId: requester.id,
      decision: "ACCEPTED",
    });

    // Strangers and the rejected rival cannot confirm.
    await assert.rejects(() => confirm(chosen.id, stranger.id, true), /live selection/);
    await assert.rejects(() => confirm(chosen.id, rival.id, true), /live selection/);
    await assert.rejects(() => confirm(other.id, rival.id, true), /live selection/);

    const byOwner = await confirm(chosen.id, requester.id, true);
    assert.ok(byOwner.passengerConfirmedPickupAt);
    assert.equal(byOwner.driverConfirmedPickupAt, null);
    await new Promise((resolve) => setTimeout(resolve, 25));
    assert.equal(
      (await confirm(chosen.id, requester.id, true)).passengerConfirmedPickupAt,
      byOwner.passengerConfirmedPickupAt,
    );
    const byDriver = await confirm(chosen.id, selected.id, true);
    assert.ok(byDriver.driverConfirmedPickupAt);
    assert.equal(byDriver.passengerConfirmedPickupAt, byOwner.passengerConfirmedPickupAt);

    // Each clears only their own side; clearing an unset side is a no-op.
    const cleared = await confirm(chosen.id, requester.id, false);
    assert.equal(cleared.passengerConfirmedPickupAt, null);
    assert.equal(cleared.driverConfirmedPickupAt, byDriver.driverConfirmedPickupAt);
    assert.equal((await confirm(chosen.id, requester.id, false)).passengerConfirmedPickupAt, null);

    // Once the Request is cancelled the selection is no longer live: no writes, facts retained.
    await db.rideRequest.update({ where: { id: ride.id }, data: { status: "CANCELLED" } });
    await assert.rejects(() => confirm(chosen.id, selected.id, false), /live selection/);
    assert.ok(
      (await db.rideRequestDriverResponse.findUniqueOrThrow({ where: { id: chosen.id } }))
        .driverConfirmedPickupAt,
    );
  } finally {
    await db.rideRequestDriverResponse.deleteMany({ where: { rideRequestId: ride.id } });
    await db.rideRequest.deleteMany({ where: { id: ride.id } });
    await db.user.deleteMany({
      where: { id: { in: [requester.id, selected.id, rival.id, stranger.id] } },
    });
  }
});

test("A selected driver stays live past the original expiry until the owner fulfils or cancels; nothing else outlasts expiry", async () => {
  const requester = await db.user.create({ data: {} });
  const [driver, rival, stranger] = await Promise.all(
    [1, 2, 3].map(() => db.user.create({ data: {} })),
  );
  const ids: string[] = [];
  const makeRequest = async (selection: boolean) => {
    const request = await requestRepository.create(requester.id, {
      destination: { type: "CUSTOM", customDestinationLabel: "El Menzah Stadium" },
      pickupAreaLabel: "Ariana",
      desiredDepartureAt: futureDate(90).toISOString(),
      passengerCount: 1,
      expiresAt: futureDate(30).toISOString(),
      note: null,
    });
    ids.push(request.id);
    if (selection) {
      await db.rideRequest.update({
        where: { id: request.id },
        data: { context: "MATCHDAY", matchDayLeg: "TO_GAME" },
      });
    }
    return request;
  };
  const expireNow = (id: string) =>
    db.rideRequest.update({ where: { id }, data: { expiresAt: new Date(Date.now() - 60_000) } });
  const coordination = (responseId: string, viewerUserId: string) =>
    responseRepository.canUseCoordination({ responseId, viewerUserId });
  const driverLink = async (driverUserId: string, requestId: string) =>
    (await responseRepository.listForDriver(driverUserId, { limit: 50 })).items.find(
      (item) => item.rideRequestId === requestId,
    )?.detailHref;
  try {
    const request = await makeRequest(true);
    const chosen = await responseRepository.submit({
      rideRequestId: request.id,
      driverUserId: driver.id,
    });
    const rejected = await responseRepository.submit({
      rideRequestId: request.id,
      driverUserId: rival.id,
    });
    assert.equal(await coordination(chosen.id, requester.id), false, "nothing before acceptance");
    await responseRepository.decide({
      rideRequestId: request.id,
      responseId: chosen.id,
      requesterUserId: requester.id,
      decision: "ACCEPTED",
    });
    assert.equal(await coordination(chosen.id, requester.id), true);
    assert.equal(await coordination(chosen.id, driver.id), true);
    assert.equal(await coordination(chosen.id, rival.id), false);
    assert.equal(await coordination(chosen.id, stranger.id), false);
    assert.equal(await coordination(rejected.id, rival.id), false, "a declined driver has no card");
    const link = `/rides/requests/${request.id}`;
    assert.equal(
      await driverLink(driver.id, request.id),
      link,
      "the selected driver can reopen it",
    );
    assert.equal(await driverLink(rival.id, request.id), null);

    // The original expiry passes: the Worker leaves the selection alone.
    await expireNow(request.id);
    await expireDueRides(db, new Date());
    assert.equal(
      (await requestRepository.getForRequester(request.id, requester.id))?.status,
      "MATCHED",
    );
    assert.equal(await coordination(chosen.id, driver.id), true);
    assert.equal(await driverLink(driver.id, request.id), link);
    // Expiry never reopens acceptance.
    await assert.rejects(
      responseRepository.decide({
        rideRequestId: request.id,
        responseId: rejected.id,
        requesterUserId: requester.id,
        decision: "ACCEPTED",
      }),
    );

    // The owner can still fulfil, and that closes the card for both people.
    const fulfilled = await requestRepository.updateStatus(request.id, requester.id, "COMPLETED");
    assert.equal(fulfilled?.status, "COMPLETED");
    assert.equal(await coordination(chosen.id, requester.id), false);
    assert.equal(await coordination(chosen.id, driver.id), false);
    assert.equal(await driverLink(driver.id, request.id), null);

    // Cancel after expiry closes it too.
    const second = await makeRequest(true);
    const secondResponse = await responseRepository.submit({
      rideRequestId: second.id,
      driverUserId: driver.id,
    });
    await responseRepository.decide({
      rideRequestId: second.id,
      responseId: secondResponse.id,
      requesterUserId: requester.id,
      decision: "ACCEPTED",
    });
    await expireNow(second.id);
    await expireDueRides(db, new Date());
    const cancelled = await requestRepository.updateStatus(second.id, requester.id, "CANCELLED");
    assert.equal(cancelled?.status, "CANCELLED");
    assert.equal(await coordination(secondResponse.id, driver.id), false);

    // Nothing else outlasts expiry: a manually matched Request and an open one both expire, and the
    // owner cannot fulfil a manually matched Request after its expiry.
    const manual = await makeRequest(false);
    await requestRepository.updateStatus(manual.id, requester.id, "MATCHED");
    const open = await makeRequest(false);
    await Promise.all([expireNow(manual.id), expireNow(open.id)]);
    assert.equal(await requestRepository.updateStatus(manual.id, requester.id, "COMPLETED"), null);
    await expireDueRides(db, new Date());
    for (const id of [manual.id, open.id]) {
      assert.equal((await requestRepository.getForRequester(id, requester.id))?.status, "EXPIRED");
    }
  } finally {
    await db.rideRequestDriverResponse.deleteMany({ where: { rideRequestId: { in: ids } } });
    await db.rideRequest.deleteMany({ where: { id: { in: ids } } });
    await db.user.deleteMany({
      where: { id: { in: [requester.id, driver.id, rival.id, stranger.id] } },
    });
  }
});

test("Community Request replies need Request visibility, and selecting a saved reply ignores later membership changes", async () => {
  const requester = await db.user.create({ data: {} });
  const [member, leaver] = await Promise.all([1, 2].map(() => db.user.create({ data: {} })));
  const community = await db.community.create({
    data: { slug: `drive-b-${requester.id}`, name: "Drive B", createdByUserId: requester.id },
  });
  let requestId: string | undefined;
  try {
    await db.communityMembership.createMany({
      data: [requester, member, leaver].map((user) => ({
        communityId: community.id,
        userId: user.id,
      })),
    });
    const request = await requestRepository.create(requester.id, {
      destination: { type: "CUSTOM", customDestinationLabel: "El Menzah Stadium" },
      pickupAreaLabel: "Ariana",
      desiredDepartureAt: futureDate(90).toISOString(),
      passengerCount: 1,
      expiresAt: futureDate(30).toISOString(),
      note: null,
      audience: { scope: "COMMUNITY", selection: "ONE", communityId: community.id },
    });
    requestId = request.id;
    await db.rideRequest.update({
      where: { id: request.id },
      data: { context: "MATCHDAY", matchDayLeg: "TO_GAME" },
    });
    const pending = await responseRepository.submit({
      rideRequestId: request.id,
      driverUserId: leaver.id,
    });
    await responseRepository.submit({ rideRequestId: request.id, driverUserId: member.id });

    // A driver who cannot see the Community Request cannot reply.
    const outsider = await db.user.create({ data: {} });
    try {
      await assert.rejects(
        responseRepository.submit({ rideRequestId: request.id, driverUserId: outsider.id }),
        { code: "RIDE_REQUEST_RESPONSE_FORBIDDEN" },
      );
    } finally {
      await db.user.deleteMany({ where: { id: outsider.id } });
    }

    // After a reply is saved, leaving the Community does not block the owner's decision.
    await db.communityMembership.updateMany({
      where: { communityId: community.id, userId: leaver.id },
      data: { leftAt: new Date() },
    });
    const selected = await responseRepository.decide({
      rideRequestId: request.id,
      responseId: pending.id,
      requesterUserId: requester.id,
      decision: "ACCEPTED",
    });
    assert.equal(selected.status, "ACCEPTED");
    assert.equal(
      (await db.rideRequest.findUniqueOrThrow({ where: { id: request.id } })).status,
      "MATCHED",
    );
    const saved = await db.rideRequestDriverResponse.findMany({
      where: { rideRequestId: request.id },
      orderBy: { createdAt: "asc" },
    });
    assert.deepEqual(
      saved.map((row) => [row.driverUserId, row.status]),
      [
        [leaver.id, "ACCEPTED"],
        [member.id, "REJECTED"],
      ],
    );
  } finally {
    if (requestId) {
      await db.rideRequestDriverResponse.deleteMany({ where: { rideRequestId: requestId } });
      await db.rideRequest.deleteMany({ where: { id: requestId } });
    }
    await db.community.deleteMany({ where: { id: community.id } });
    await db.user.deleteMany({ where: { id: { in: [requester.id, member.id, leaver.id] } } });
  }
});

interface RideFixture {
  readonly driver: { readonly id: string };
  readonly passengers: ReadonlyArray<{ readonly id: string }>;
  readonly offer: { readonly id: string };
  readonly extraUserIds?: readonly string[];
}

test("booked seats protect agreed terms; harmless edits and appended stops stay allowed", async () => {
  const fixture = await createRideFixture({ totalSeats: 3, passengerCount: 2 });
  try {
    const passenger = fixture.passengers[0]!;
    const requested = await participationRepository.requestParticipation(
      fixture.offer.id,
      passenger.id,
      {
        seatCount: 1,
        termsVersion: fixture.offer.termsVersion,
      },
    );
    assert.ok(requested);
    const stops = [
      { sequence: 0, areaLabel: "Aouina", placeId: null },
      { sequence: 1, areaLabel: "Charguia", placeId: null },
    ];
    // The edit form resubmits every field: unchanged values are not a change and do not bump the version.
    const same = await offerRepository.update(fixture.offer.id, fixture.driver.id, {
      waypoints: stops,
      departureAt: fixture.offer.departureAt,
      originAreaLabel: "Lac 2",
      vehicleMake: "Dacia",
      note: "Bring a small bag",
    });
    assert.equal(same?.termsVersion, fixture.offer.termsVersion);
    for (const change of [
      { departureAt: futureDate(120).toISOString() },
      { originAreaLabel: "La Marsa" },
      { vehicleModel: "Duster" },
      { compensationTerms: { type: "CASH", amountMinor: 500, currency: "TND", basis: "PER_SEAT" } },
      { destination: { type: "CUSTOM", customDestinationLabel: "Sousse" } },
      { waypoints: [stops[0]!] },
      { waypoints: [{ ...stops[0]!, areaLabel: "Ariana" }, stops[1]!] },
      { waypoints: [stops[0]!, { ...stops[1]!, latitude: 36.8, longitude: 10.2 }] },
    ] as const) {
      await assert.rejects(
        () => offerRepository.update(fixture.offer.id, fixture.driver.id, change as never),
        { code: "RIDE_OFFER_TERMS_LOCKED" },
      );
    }
    await assert.rejects(
      () =>
        offerRepository.update(fixture.offer.id, fixture.driver.id, {
          departureAt: futureDate(180).toISOString(),
          waypoints: [...stops, { sequence: 2, areaLabel: "Bardo", placeId: null }],
        }),
      { code: "RIDE_OFFER_TERMS_LOCKED" },
      "appending a stop cannot mask a simultaneous protected terms change",
    );
    // Appending a stop after the existing ones does not alter any agreed stop, but moves the version.
    const appended = await offerRepository.update(fixture.offer.id, fixture.driver.id, {
      waypoints: [...stops, { sequence: 2, areaLabel: "Bardo", placeId: null }],
    });
    assert.equal(appended?.termsVersion, fixture.offer.termsVersion + 1);
    assert.equal(appended?.waypoints.length, 3);
    await assert.rejects(
      () =>
        participationRepository.requestParticipation(fixture.offer.id, fixture.passengers[1]!.id, {
          seatCount: 1,
          termsVersion: fixture.offer.termsVersion,
        }),
      { code: "RIDE_OFFER_TERMS_CHANGED" },
      "a booking prepared before a waypoint-only version change cannot be accepted",
    );
    const currentVersionBooking = await participationRepository.requestParticipation(
      fixture.offer.id,
      fixture.passengers[1]!.id,
      { seatCount: 1, termsVersion: appended!.termsVersion },
    );
    const storedAgreement = await db.rideParticipation.findUniqueOrThrow({
      where: { id: currentVersionBooking!.id },
      select: { agreedTermsVersion: true },
    });
    assert.equal(storedAgreement.agreedTermsVersion, appended!.termsVersion);
    // Without live seats, the terms may change.
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: requested.id,
      actorUserId: passenger.id,
      status: "CANCELLED",
    });
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: currentVersionBooking!.id,
      actorUserId: fixture.passengers[1]!.id,
      status: "CANCELLED",
    });
    const moved = await offerRepository.update(fixture.offer.id, fixture.driver.id, {
      originAreaLabel: "La Marsa",
    });
    assert.equal(moved?.originAreaLabel, "La Marsa");
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("a seat request agrees to the terms it was shown, snapshots the drop-off and keeps attempts apart", async () => {
  const fixture = await createRideFixture({ totalSeats: 2, passengerCount: 2 });
  try {
    const [first, second] = fixture.passengers;
    const version = fixture.offer.termsVersion;
    await offerRepository.update(fixture.offer.id, fixture.driver.id, {
      waypoints: [
        { sequence: 0, areaLabel: "Aouina", placeId: null, latitude: 36.85, longitude: 10.27 },
        { sequence: 1, areaLabel: "Charguia", placeId: null },
      ],
    });
    await assert.rejects(
      () =>
        participationRepository.requestParticipation(fixture.offer.id, first!.id, {
          seatCount: 1,
        }),
      { code: "RIDE_OFFER_TERMS_CHANGED" },
    );
    assert.equal(
      await db.rideParticipation.count({ where: { rideOfferId: fixture.offer.id } }),
      0,
      "a missing terms version must not create a participation",
    );
    // A view from before the edit cannot agree to the edited terms.
    await assert.rejects(
      () =>
        participationRepository.requestParticipation(fixture.offer.id, first!.id, {
          seatCount: 1,
          termsVersion: version,
        }),
      { code: "RIDE_OFFER_TERMS_CHANGED" },
    );
    await assert.rejects(
      () =>
        participationRepository.requestParticipation(fixture.offer.id, first!.id, {
          seatCount: 1,
          termsVersion: version + 1,
          dropoffSequence: 9,
        }),
      { code: "RIDE_DROPOFF_INVALID" },
    );
    const stop = await participationRepository.requestParticipation(fixture.offer.id, first!.id, {
      seatCount: 1,
      termsVersion: version + 1,
      dropoffSequence: 0,
    });
    assert.deepEqual(stop?.dropoff, { label: "Aouina" });
    const storedStopSnapshot = await db.rideParticipation.findUniqueOrThrow({
      where: { id: stop!.id },
      select: { agreedTermsVersion: true, dropoffLatitude: true, dropoffLongitude: true },
    });
    assert.equal(storedStopSnapshot.agreedTermsVersion, version + 1);
    assert.equal(Number(storedStopSnapshot.dropoffLatitude), 36.85);
    assert.equal(Number(storedStopSnapshot.dropoffLongitude), 10.27);
    // No stop chosen: the Offer destination is recorded as the agreed drop-off, not left to be inferred later.
    const destination = await participationRepository.requestParticipation(
      fixture.offer.id,
      second!.id,
      {
        seatCount: 1,
        termsVersion: version + 1,
      },
    );
    assert.deepEqual(destination?.dropoff, { label: "Stade Olympique de Rades" });

    // Cancel and book again with a different stop: the earlier attempt keeps its label only.
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: stop!.id,
      actorUserId: first!.id,
      status: "CANCELLED",
    });
    const rebooked = await participationRepository.requestParticipation(
      fixture.offer.id,
      first!.id,
      {
        seatCount: 1,
        termsVersion: version + 1,
        dropoffSequence: 1,
      },
    );
    assert.deepEqual(rebooked?.dropoff, { label: "Charguia" });
    const row = await db.rideParticipation.findUniqueOrThrow({
      where: { id: stop!.id },
      include: { attempts: true },
    });
    assert.equal(row.attemptNumber, 2);
    assert.deepEqual(
      row.attempts.map((attempt) => [attempt.attemptNumber, attempt.dropoffLabel]),
      [[1, "Aouina"]],
    );
    assert.equal(row.dropoffLatitude, null);

    // Stop points: the driver and an accepted seat see them; a pending seat, a stranger and the public do not.
    assert.equal(
      (await offerRepository.listStopsForViewer(fixture.offer.id, fixture.driver.id))?.[0]
        ?.latitude,
      36.85,
    );
    assert.equal(await offerRepository.listStopsForViewer(fixture.offer.id, first!.id), null);
    await participationRepository.updateParticipationStatus({
      rideOfferId: fixture.offer.id,
      participationId: stop!.id,
      actorUserId: fixture.driver.id,
      status: "ACCEPTED",
    });
    assert.equal(
      (await offerRepository.listStopsForViewer(fixture.offer.id, first!.id))?.length,
      2,
    );
    assert.equal(await offerRepository.listStopsForViewer(fixture.offer.id, second!.id), null);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("agreed drop-off labels and points continue to satisfy Ride-owned database constraints", async () => {
  const fixture = await createRideFixture({ totalSeats: 1, passengerCount: 1 });
  try {
    const passenger = fixture.passengers[0]!;
    const seat = await participationRepository.requestParticipation(
      fixture.offer.id,
      passenger.id,
      {
        seatCount: 1,
        termsVersion: fixture.offer.termsVersion,
      },
    );
    assert.deepEqual(seat?.dropoff, { label: "Stade Olympique de Rades" });
    const view = await participationRepository.getForPassenger(fixture.offer.id, passenger.id);
    assert.deepEqual(view?.dropoff, { label: "Stade Olympique de Rades" });
    await assert.rejects(
      () => db.rideParticipation.update({ where: { id: seat!.id }, data: { dropoffLabel: "  " } }),
      /dropoff_label_check/,
    );
    await assert.rejects(
      () =>
        db.rideParticipation.update({
          where: { id: seat!.id },
          data: { dropoffLabel: "X", dropoffLatitude: 91, dropoffLongitude: 10 },
        }),
      /dropoff_range_check/,
    );
  } finally {
    await cleanupRideFixture(fixture);
  }
});

test("driver account cascade removes a live Ride Offer, its participants and its waypoints", async () => {
  const fixture = await createRideFixture({ totalSeats: 2, passengerCount: 1 });
  try {
    const passenger = fixture.passengers[0]!;
    const seat = await participationRepository.requestParticipation(
      fixture.offer.id,
      passenger.id,
      {
        seatCount: 1,
        termsVersion: fixture.offer.termsVersion,
      },
    );
    assert.ok(seat);
    assert.ok((await db.rideOfferWaypoint.count({ where: { rideOfferId: fixture.offer.id } })) > 0);

    await db.user.delete({ where: { id: fixture.driver.id } });

    assert.equal(await db.rideOffer.count({ where: { id: fixture.offer.id } }), 0);
    assert.equal(await db.rideParticipation.count({ where: { rideOfferId: fixture.offer.id } }), 0);
    assert.equal(await db.rideOfferWaypoint.count({ where: { rideOfferId: fixture.offer.id } }), 0);
  } finally {
    await cleanupRideFixture(fixture);
  }
});

async function createRideFixture(input: {
  readonly totalSeats: number;
  readonly passengerCount: number;
}): Promise<RideFixture> {
  const driver = await db.user.create({ data: {} });
  const passengers = await Promise.all(
    Array.from({ length: input.passengerCount }, () => db.user.create({ data: {} })),
  );
  const offer = await offerRepository.create(driver.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "Stade Olympique de Rades" },
    originAreaLabel: "Lac 2",
    departureAt: futureDate(60).toISOString(),
    totalSeats: input.totalSeats,
    vehicleMake: "Dacia",
    vehicleModel: "Sandero",
    vehicleColor: "White",
    note: null,
    waypoints: [
      { sequence: 0, areaLabel: "Aouina", placeId: null },
      { sequence: 1, areaLabel: "Charguia", placeId: null },
    ],
  });

  return { driver, passengers, offer };
}

async function cleanupRideFixture(fixture: RideFixture): Promise<void> {
  await db.rideMeetingPoint.deleteMany({
    where: { participation: { rideOfferId: fixture.offer.id } },
  });
  await db.rideParticipation.deleteMany({ where: { rideOfferId: fixture.offer.id } });
  await db.rideOfferWaypoint.deleteMany({ where: { rideOfferId: fixture.offer.id } });
  await db.rideOffer.deleteMany({ where: { id: fixture.offer.id } });
  await db.user.deleteMany({
    where: {
      id: {
        in: [
          fixture.driver.id,
          ...fixture.passengers.map((passenger) => passenger.id),
          ...(fixture.extraUserIds ?? []),
        ],
      },
    },
  });
}

function futureDate(minutesFromNow: number): Date {
  return new Date(Date.now() + minutesFromNow * 60_000);
}

test("a driver's page of responses links each Community Request through a group both people are still in", async () => {
  const [driver, requester, former] = await Promise.all(
    [1, 2, 3].map(() => db.user.create({ data: {} })),
  );
  assert.ok(driver && requester && former);
  const community = await db.community.create({
    data: {
      slug: `ride-links-${driver.id}`,
      name: "Ride links",
      createdByUserId: driver.id,
      memberships: {
        create: [
          { userId: driver.id },
          { userId: requester.id },
          { userId: former.id, leftAt: new Date() },
        ],
      },
    },
  });
  const ids: string[] = [];
  try {
    for (const requesterUserId of [requester.id, former.id, requester.id]) {
      const { id } = await db.rideRequest.create({
        data: {
          requesterUserId,
          context: "MATCHDAY",
          matchDayLeg: "TO_GAME",
          customDestinationLabel: "Stadium",
          pickupAreaLabel: "Ariana",
          desiredDepartureAt: futureDate(90),
          passengerCount: 1,
          expiresAt: futureDate(60),
          audienceScope: "COMMUNITY",
          communityAudiences: { create: { communityId: community.id } },
          driverResponses: { create: { driverUserId: driver.id } },
        },
      });
      ids.push(id);
    }
    const page = await responseRepository.listForDriver(driver.id, { limit: 20 });
    const links = new Map(page.items.map((item) => [item.rideRequestId, item.detailHref]));
    const link = (id: string) => `/rides/requests/${id}?community=${community.id}`;
    assert.equal(links.get(ids[0]!), link(ids[0]!));
    assert.equal(links.get(ids[1]!), null, "the requester left, so there is no authorized link");
    assert.equal(links.get(ids[2]!), link(ids[2]!));
  } finally {
    await db.rideRequestDriverResponse.deleteMany({ where: { rideRequestId: { in: ids } } });
    await db.rideRequest.deleteMany({ where: { id: { in: ids } } });
    await db.communityMembership.deleteMany({ where: { communityId: community.id } });
    await db.community.delete({ where: { id: community.id } });
    await db.user.deleteMany({ where: { id: { in: [driver.id, requester.id, former.id] } } });
  }
});
