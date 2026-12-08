import assert from "node:assert/strict";
import type { Server } from "node:http";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("DATABASE_URL is required for Pitch directions integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "pitch-directions-integration-token",
});
const db = getDatabaseClient();

test("production HTTP wiring serves approved Pitch venue reads publicly and gates routing to members", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const loginUsername = `pitch_dir_${suffix.replaceAll("-", "")}`;
  const placeIds: string[] = [];
  let reviewerId: string | null = null;
  let customerUserId: string | null = null;
  let container: ReturnType<typeof createContainer> | null = null;
  let server: Server | null = null;

  try {
    const reviewer = await db.user.create({ data: {} });
    reviewerId = reviewer.id;
    const fixture = async (
      key: string,
      options: {
        status: "APPROVED" | "PENDING";
        latitude: number | null;
        longitude: number | null;
      },
    ) => {
      const place = await db.place.create({
        data: {
          slug: `pitch-dir-${key}-${suffix}`,
          name: `Pitch Directions ${key} ${suffix}`,
          address: `${key} Directions Road`,
          city: "Tunis",
          countryCode: "TN",
          timezone: "Africa/Tunis",
          latitude: options.latitude,
          longitude: options.longitude,
          submissionOrigin: "OWNER",
          suggestedByUserId: reviewer.id,
          moderationStatus: "APPROVED",
          capabilities: {
            create: {
              kind: "PITCH",
              status: options.status,
              summary: "Directions fixture",
              hourlyRateMinor: 0,
              currency: "TND",
              ...(options.status === "APPROVED" ? { reviewedByUserId: reviewer.id } : {}),
            },
          },
        },
      });
      placeIds.push(place.id);
      return place.id;
    };
    const approved = await fixture("approved", {
      status: "APPROVED",
      latitude: 36.8,
      longitude: 10.18,
    });
    const zero = await fixture("zero", { status: "APPROVED", latitude: 0, longitude: 0 });
    const noPoint = await fixture("nopoint", {
      status: "APPROVED",
      latitude: null,
      longitude: null,
    });
    const pending = await fixture("pending", {
      status: "PENDING",
      latitude: 36.8,
      longitude: 10.18,
    });

    container = createContainer(config);
    server = createApp(config, container).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const origin = `http://127.0.0.1:${address.port}`;
    const venueUrl = (id: string) => `${origin}/api/public/v1/pitch/${id}/directions-venue`;
    const routeUrl = (id: string) => `${origin}/api/v1/pitch/${id}/driving-directions`;
    const body = JSON.stringify({ origin: { latitude: 36.81, longitude: 10.17 } });
    const jsonHeaders = { origin: config.WEB_ORIGIN, "content-type": "application/json" };

    // Public venue read: the real approved-Pitch reader against PostgreSQL.
    const venue = await fetch(venueUrl(approved));
    assert.equal(venue.status, 200);
    assert.equal(venue.headers.get("cache-control"), "no-store");
    const venueBody = (await venue.json()) as {
      coordinates: { latitude: number; longitude: number };
      address: string;
      routingAvailable: boolean;
    };
    assert.deepEqual(venueBody.coordinates, { latitude: 36.8, longitude: 10.18 });
    assert.equal(venueBody.address, "approved Directions Road");
    assert.equal(venueBody.routingAvailable, false, "no routing provider is configured");

    const zeroVenue = await fetch(venueUrl(zero));
    assert.equal(zeroVenue.status, 200);
    assert.deepEqual(((await zeroVenue.json()) as { coordinates: unknown }).coordinates, {
      latitude: 0,
      longitude: 0,
    });

    const missingPoint = await fetch(venueUrl(noPoint));
    assert.equal(missingPoint.status, 200);
    assert.equal(await missingPoint.json(), null);

    // Unapproved and unknown venues are never disclosed.
    assert.equal((await fetch(venueUrl(pending))).status, 404);
    assert.equal((await fetch(venueUrl(randomUUID()))).status, 404);

    // Routing requires an authenticated member.
    const guest = await fetch(routeUrl(approved), {
      method: "POST",
      headers: jsonHeaders,
      body,
    });
    assert.equal(guest.status, 401);

    const registered = await fetch(`${origin}/api/public/v1/auth/register`, {
      method: "POST",
      headers: jsonHeaders,
      body: JSON.stringify({
        loginUsername,
        displayUsername: loginUsername,
        displayName: "Pitch directions member",
        password: "correct horse battery staple",
      }),
    });
    assert.equal(registered.status, 201);
    customerUserId =
      (await db.webCredential.findUnique({ where: { loginUsername }, select: { userId: true } }))
        ?.userId ?? null;
    const cookie = registered.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const member = { ...jsonHeaders, cookie };

    const unavailable = await fetch(routeUrl(approved), { method: "POST", headers: member, body });
    assert.equal(unavailable.status, 200);
    assert.equal(unavailable.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(await unavailable.json(), { ok: false, reason: "UNAVAILABLE" });

    const invalid = await fetch(routeUrl(approved), {
      method: "POST",
      headers: member,
      body: JSON.stringify({ origin: { latitude: 120, longitude: 10 } }),
    });
    assert.equal(invalid.status, 400);

    assert.equal(
      (await fetch(routeUrl(pending), { method: "POST", headers: member, body })).status,
      404,
    );
    assert.equal(
      (await fetch(routeUrl(randomUUID()), { method: "POST", headers: member, body })).status,
      404,
    );
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => (error ? reject(error) : resolve())),
      );
    }
    container?.redis.close();
    if (!customerUserId) {
      customerUserId =
        (await db.webCredential.findUnique({ where: { loginUsername }, select: { userId: true } }))
          ?.userId ?? null;
    }
    await db.placeCapability.deleteMany({ where: { placeId: { in: placeIds } } });
    await db.place.deleteMany({ where: { id: { in: placeIds } } });
    if (customerUserId) {
      await db.auditLog.deleteMany({ where: { actorUserId: customerUserId } });
      await db.user.delete({ where: { id: customerUserId } });
    }
    if (reviewerId) await db.user.deleteMany({ where: { id: reviewerId } });
    await db.$disconnect();
  }
});
