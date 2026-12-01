import assert from "node:assert/strict";
import test from "node:test";
import { loadApiConfig } from "@hooma/config";
import { getDatabaseClient } from "@hooma/database";
import { createApp } from "../apps/api/src/bootstrap/app.js";
import { createContainer } from "../apps/api/src/bootstrap/container.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL is required for Pitch recovery integration tests");

const config = loadApiConfig({
  ...process.env,
  NODE_ENV: "test",
  DATABASE_URL: databaseUrl,
  WEB_ORIGIN: "http://localhost:5173",
  TELEGRAM_ORIGIN: "http://localhost:5174",
  TELEGRAM_BOT_TOKEN: "pitch-recovery-integration-token",
});
const db = getDatabaseClient();

test("authenticated HTTP retry recovers its committed booking after availability removes the slot", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const appOwner = await db.user.create({ data: {} });
  const reviewer = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-recovery-${suffix}`,
      name: `Pitch Recovery ${suffix}`,
      address: "10 Recovery Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      city: "Tunis",
      houma: "Centre",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: appOwner.id,
      ownerships: { create: { userId: appOwner.id, verifiedByUserId: reviewer.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Authenticated booking recovery fixture",
          hourlyRateMinor: 0,
          currency: "TND",
          reviewedByUserId: reviewer.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Recovery field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  await db.pitchResourceSchedule.create({
    data: { resourceId: resource.id, weekday: "WEDNESDAY", startMinute: 1080, endMinute: 1200 },
  });

  const container = createContainer(config);
  const server = createApp(config, container).listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const origin = `http://127.0.0.1:${address.port}`;
  const loginUsername = `pitch_recovery_${suffix.replaceAll("-", "")}`;
  let customerUserId: string | null = null;

  try {
    const registered = await fetch(`${origin}/api/public/v1/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.WEB_ORIGIN },
      body: JSON.stringify({
        loginUsername,
        displayUsername: loginUsername,
        displayName: "Pitch recovery customer",
        password: "correct horse battery staple",
      }),
    });
    assert.equal(registered.status, 201);
    const credential = await db.webCredential.findUnique({
      where: { loginUsername },
      select: { userId: true },
    });
    customerUserId = credential?.userId ?? null;
    const cookie = registered.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie, "registration must establish the authenticated customer session");
    const headers = { cookie, origin: config.WEB_ORIGIN, "content-type": "application/json" };
    const startsAt = "2030-06-12T17:00:00.000Z";
    const idempotencyKey = "b4493e8f-b809-4fca-9648-8f571a150f39";
    const searchUrl = new URL("/api/public/v1/pitch/search", origin);
    searchUrl.searchParams.set("date", "2030-06-12");
    searchUrl.searchParams.set("placeId", place.id);

    const initialAvailability = await fetch(searchUrl, { headers: { cookie } });
    assert.equal(initialAvailability.status, 200);
    const initialSlots = (await initialAvailability.json()) as {
      items: { resourceId: string; startsAt: string }[];
    };
    assert.ok(
      initialSlots.items.some(
        (slot) => slot.resourceId === resource.id && slot.startsAt === startsAt,
      ),
      "the target slot must be available before the authenticated booking commits",
    );

    const bookingUrl = `${origin}/api/v1/pitch/${encodeURIComponent(place.id)}/resources/${encodeURIComponent(resource.id)}/bookings`;
    const bookingBody = JSON.stringify({ startsAt, durationMinutes: 60, idempotencyKey });
    const responseLostByClient = await fetch(bookingUrl, {
      method: "POST",
      headers,
      body: bookingBody,
    });
    assert.equal(responseLostByClient.status, 201);
    await responseLostByClient.body?.cancel();
    assert.equal(await db.pitchBooking.count({ where: { resourceId: resource.id, startsAt } }), 1);

    const refreshedAvailability = await fetch(searchUrl, { headers: { cookie } });
    assert.equal(refreshedAvailability.status, 200);
    const refreshedSlots = (await refreshedAvailability.json()) as {
      items: { resourceId: string; startsAt: string }[];
    };
    assert.equal(
      refreshedSlots.items.some(
        (slot) => slot.resourceId === resource.id && slot.startsAt === startsAt,
      ),
      false,
      "a committed booking must remove its original slot from live availability",
    );

    const retried = await fetch(bookingUrl, { method: "POST", headers, body: bookingBody });
    assert.equal(retried.status, 200);
    const retriedBooking = (await retried.json()) as { id: string };
    assert.equal(
      await db.pitchBooking.count({ where: { resourceId: resource.id, startsAt } }),
      1,
      "idempotent recovery must not create a second booking",
    );
    const detail = await fetch(`${origin}/api/v1/pitch/bookings/${retriedBooking.id}`, {
      headers: { cookie },
    });
    assert.equal(detail.status, 200);
    assert.equal(((await detail.json()) as { id: string }).id, retriedBooking.id);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    container.redis.close();
    const booking = customerUserId
      ? await db.pitchBooking.findUnique({
          where: {
            bookedByUserId_idempotencyKey: {
              bookedByUserId: customerUserId,
              idempotencyKey: "b4493e8f-b809-4fca-9648-8f571a150f39",
            },
          },
          select: { id: true },
        })
      : null;
    if (booking) {
      await db.auditLog.deleteMany({ where: { entityId: booking.id } });
      await db.outboxEvent.deleteMany({ where: { aggregateId: booking.id } });
      await db.pitchBooking.delete({ where: { id: booking.id } });
    }
    await db.pitchAvailabilityWatch.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchRateRule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.placeCapability.delete({ where: { id: place.capabilities[0]!.id } });
    await db.place.delete({ where: { id: place.id } });
    if (customerUserId) {
      await db.auditLog.deleteMany({ where: { actorUserId: customerUserId } });
      await db.user.delete({ where: { id: customerUserId } });
    }
    await db.user.deleteMany({ where: { id: { in: [appOwner.id, reviewer.id] } } });
    await db.$disconnect();
  }
});
