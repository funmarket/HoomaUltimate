import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL is required for Home Ride discovery integration tests");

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

async function createRide(base: string, cookie: string, label: string, audience: unknown) {
  const response = await fetch(`${base}/api/v1/rides/requests`, {
    method: "POST",
    headers: headers(cookie),
    body: JSON.stringify({
      context: "GENERAL",
      destination: { type: "CUSTOM", customDestinationLabel: label },
      pickupAreaLabel: `${label} area`,
      pickupLocation: { label: "Private gate", latitude: 36.81, longitude: 10.18 },
      desiredDepartureAt: futureDate(120),
      passengerCount: 1,
      compensationTerms: { type: "FREE" },
      expiresAt: futureDate(90),
      note: "Private note.",
      audience,
    }),
  });
  assert.equal(response.status, 201);
  return (await response.json()) as { id: string };
}

async function homeRideIds(base: string) {
  // Anonymous read: exactly what a visitor's Home sees.
  const response = await fetch(`${base}/api/public/v1/discovery/now?limit=50`);
  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    items: Array<{ sourceDomain: string; sourceId: string; href: string; sourceLabel: string }>;
  };
  const body = JSON.stringify(payload);
  assert.doesNotMatch(body, /"(?:latitude|longitude|requester|audience|note)"/);
  return payload.items
    .filter((item) => item.sourceDomain === "RIDES")
    .map((item) => ({ id: item.sourceId, href: item.href, sourceLabel: item.sourceLabel }));
}

test("Home shows only Everyone Ride requests that are open and unexpired, one card each", async () => {
  const container = createContainer(config);
  const app = createApp(config, container);
  const server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;
  const suffix = `home_ride_${Date.now().toString(36)}`;
  const userIds: string[] = [];

  try {
    const requester = await register(base, `${suffix}_requester`);
    userIds.push(requester.userId);

    // A private HOOMA target: a scoped Ride request must never leak onto Home.
    const hoomaResponse = await fetch(`${base}/api/v1/communities`, {
      method: "POST",
      headers: headers(requester.cookie),
      body: JSON.stringify({ name: `Home ride ${suffix}`, visibility: "PRIVATE" }),
    });
    assert.equal(hoomaResponse.status, 201);
    const hooma = (await hoomaResponse.json()) as { id: string };

    const everyone = await createRide(base, requester.cookie, "Everyone ride", { scope: "GLOBAL" });
    const hoomaOnly = await createRide(base, requester.cookie, "HOOMA ride", {
      scope: "COMMUNITY",
      selection: "ONE",
      communityId: hooma.id,
    });
    const cancelled = await createRide(base, requester.cookie, "Cancelled ride", {
      scope: "GLOBAL",
    });
    const expired = await createRide(base, requester.cookie, "Expired ride", { scope: "GLOBAL" });

    // Terminal and deadline changes: the Ride owner's own state, not a Home-only rule.
    await db.rideRequest.update({
      where: { id: expired.id },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    let ids = (await homeRideIds(base)).map((item) => item.id);
    assert.ok(ids.includes(everyone.id), "Everyone request appears on Home");
    assert.ok(!ids.includes(hoomaOnly.id), "HOOMA-scoped request never appears on Home");
    assert.ok(!ids.includes(expired.id), "expired request never appears on Home");
    assert.equal(
      ids.filter((id) => id === everyone.id).length,
      1,
      "one card per canonical Ride ID",
    );
    const card = (await homeRideIds(base)).find((item) => item.id === everyone.id);
    assert.equal(card?.href, `/rides/requests/${everyone.id}`);
    assert.equal(card?.sourceLabel, "RIDE · EVERYONE");

    // Cancelling the Everyone request removes its card on the next refresh.
    const cancelResponse = await fetch(`${base}/api/v1/rides/requests/${cancelled.id}/cancel`, {
      method: "POST",
      headers: headers(requester.cookie),
    });
    assert.equal(cancelResponse.status, 200);
    ids = (await homeRideIds(base)).map((item) => item.id);
    assert.ok(!ids.includes(cancelled.id), "a cancelled request leaves Home on refresh");
    assert.ok(ids.includes(everyone.id), "other Everyone requests remain");
  } finally {
    await db.rideRequest.deleteMany({ where: { requesterUserId: { in: userIds } } });
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
