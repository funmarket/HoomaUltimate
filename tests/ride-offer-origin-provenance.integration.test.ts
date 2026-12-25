import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";
import { seedDriverCard } from "./helpers/ride-driver-card.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Ride origin provenance tests");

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

/** The full offer body the edit page sends. Origin is passed only when the test supplies it. */
function offerBody(overrides: Record<string, unknown> = {}) {
  return {
    context: "GENERAL",
    destination: {
      type: "CUSTOM",
      customDestinationLabel: "Stade Olympique de Rades",
      latitude: 36.8,
      longitude: 10.2,
    },
    originAreaLabel: "Lac 2",
    departureAt: futureDate(90),
    totalSeats: 2,
    compensationTerms: { type: "FREE" },
    note: null,
    waypoints: [],
    ...overrides,
  };
}

function createRideTestContainer() {
  const container = createContainer(config);
  container.apiRateLimiter.consume = async () => ({
    allowed: true,
    limit: 6000,
    remaining: 5999,
    retryAfterSeconds: 60,
  });
  return container;
}

test("an unrelated Offer edit keeps a canonical Place or Event origin, and an explicit manual origin replaces it", async () => {
  const suffix = Date.now().toString(36);
  const driverName = `origin_driver_${suffix}`;
  const container = createRideTestContainer();
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  const driver = await register(base, driverName);
  await seedDriverCard(db, driver.userId);
  const place = await db.place.create({
    data: {
      slug: `origin-place-${suffix}`,
      name: "Origin venue",
      address: "Public venue address",
      suggestedByUserId: driver.userId,
      moderationStatus: "APPROVED",
      latitude: 36.801,
      longitude: 10.211,
    },
  });
  const event = await db.event.create({
    data: {
      timezone: "Africa/Tunis",
      createdByUserId: driver.userId,
      type: "WATCH",
      title: `Origin event ${suffix}`,
      startsAt: new Date(Date.now() + 3600_000),
      placeId: place.id,
    },
  });

  const offerIds: string[] = [];
  try {
    async function create(originLocation: Record<string, unknown>) {
      const response = await fetch(`${base}/api/v1/rides/offers`, {
        method: "POST",
        headers: headers(driver.cookie),
        body: JSON.stringify(offerBody({ originLocation })),
      });
      assert.equal(response.status, 201);
      const created = (await response.json()) as { id: string };
      offerIds.push(created.id);
      return created.id;
    }

    async function editUnrelated(offerId: string, note: string) {
      // Same shape as the edit page's save when the origin was not changed: no originLocation key.
      const response = await fetch(`${base}/api/v1/rides/offers/${offerId}`, {
        method: "PATCH",
        headers: headers(driver.cookie),
        body: JSON.stringify(offerBody({ note })),
      });
      assert.equal(response.status, 200, await response.clone().text());
    }

    async function manage(offerId: string) {
      const response = await fetch(`${base}/api/v1/rides/offers/${offerId}/manage`, {
        headers: headers(driver.cookie),
      });
      assert.equal(response.status, 200);
      return (await response.json()) as {
        note: string | null;
        originPlaceId: string | null;
        originEventId: string | null;
        originLocation: { label: string; latitude: number; longitude: number } | null;
      };
    }

    // 1-3. Canonical Place origin survives an unrelated edit with its reference and coordinates.
    const placeOfferId = await create({ type: "PLACE", placeId: place.id });
    const beforePlace = await manage(placeOfferId);
    assert.equal(beforePlace.originPlaceId, place.id);
    assert.equal(beforePlace.originLocation?.latitude, 36.801);
    await editUnrelated(placeOfferId, "Changed the note only");
    const afterPlace = await manage(placeOfferId);
    assert.equal(afterPlace.note, "Changed the note only");
    assert.equal(afterPlace.originPlaceId, place.id, "Place reference must survive");
    assert.equal(afterPlace.originEventId, null);
    assert.deepEqual(afterPlace.originLocation, beforePlace.originLocation);

    // 4. Canonical Event origin survives the same unrelated edit.
    const eventOfferId = await create({ type: "EVENT", eventId: event.id });
    const beforeEvent = await manage(eventOfferId);
    assert.equal(beforeEvent.originEventId, event.id);
    await editUnrelated(eventOfferId, "Event origin unchanged");
    const afterEvent = await manage(eventOfferId);
    assert.equal(afterEvent.originEventId, event.id, "Event reference must survive");
    assert.equal(afterEvent.originPlaceId, null);
    assert.deepEqual(afterEvent.originLocation, beforeEvent.originLocation);

    // 5. An explicit manual origin replaces the reference and clears it.
    const replacement = {
      label: "Private driveway",
      latitude: 36.9,
      longitude: 10.3,
    };
    const replaceResponse = await fetch(`${base}/api/v1/rides/offers/${placeOfferId}`, {
      method: "PATCH",
      headers: headers(driver.cookie),
      body: JSON.stringify(offerBody({ originLocation: replacement })),
    });
    assert.equal(replaceResponse.status, 200, await replaceResponse.clone().text());
    const replaced = await manage(placeOfferId);
    assert.equal(replaced.originPlaceId, null, "obsolete Place reference must be cleared");
    assert.equal(replaced.originEventId, null);
    assert.deepEqual(replaced.originLocation, replacement);

    const eventReplaceResponse = await fetch(`${base}/api/v1/rides/offers/${eventOfferId}`, {
      method: "PATCH",
      headers: headers(driver.cookie),
      body: JSON.stringify(offerBody({ originLocation: replacement })),
    });
    assert.equal(eventReplaceResponse.status, 200, await eventReplaceResponse.clone().text());
    const eventReplaced = await manage(eventOfferId);
    assert.equal(eventReplaced.originEventId, null, "obsolete Event reference must be cleared");
    assert.equal(eventReplaced.originPlaceId, null);
    assert.deepEqual(eventReplaced.originLocation, replacement);
  } finally {
    if (offerIds.length > 0) {
      await db.rideOffer.deleteMany({ where: { id: { in: offerIds } } });
    }
    await db.event.deleteMany({ where: { id: event.id } });
    await db.place.deleteMany({ where: { id: place.id } });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
