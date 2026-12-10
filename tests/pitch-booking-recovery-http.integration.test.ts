import assert from "node:assert/strict";
import type { Server } from "node:http";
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
  const loginUsername = `pitch_recovery_${suffix.replaceAll("-", "")}`;
  const idempotencyKey = "b4493e8f-b809-4fca-9648-8f571a150f39";
  let appOwnerId: string | null = null;
  let reviewerId: string | null = null;
  let placeId: string | null = null;
  let pitchCapabilityId: string | null = null;
  let resourceId: string | null = null;
  let customerUserId: string | null = null;
  let container: ReturnType<typeof createContainer> | null = null;
  let server: Server | null = null;

  try {
    const appOwner = await db.user.create({ data: {} });
    appOwnerId = appOwner.id;
    const reviewer = await db.user.create({ data: {} });
    reviewerId = reviewer.id;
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
    placeId = place.id;
    const pitchCapability = place.capabilities[0]!;
    pitchCapabilityId = pitchCapability.id;
    const resource = await db.pitchResource.create({
      data: {
        pitchCapabilityId: pitchCapability.id,
        name: "Recovery field",
        format: "FIVE_V_FIVE",
        surfaceType: "ARTIFICIAL_TURF",
        environment: "OUTDOOR",
        slotDurationMinutes: 60,
        baseRateMinor: 0,
        currency: "TND",
      },
    });
    resourceId = resource.id;
    await db.pitchResourceSchedule.create({
      data: { resourceId: resource.id, weekday: "WEDNESDAY", startMinute: 1080, endMinute: 1200 },
    });

    container = createContainer(config);
    server = createApp(config, container).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const origin = `http://127.0.0.1:${address.port}`;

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
    const bookingBody = JSON.stringify({
      startsAt,
      durationMinutes: 60,
      idempotencyKey,
      callbackPhone: "+21620123456",
      expectedAmountMinor: 0,
      expectedCurrency: "TND",
    });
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
    const booking = customerUserId
      ? await db.pitchBooking.findUnique({
          where: {
            bookedByUserId_idempotencyKey: {
              bookedByUserId: customerUserId,
              idempotencyKey,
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
    if (resourceId) {
      await db.pitchAvailabilityWatch.deleteMany({ where: { resourceId } });
      await db.pitchScheduleBlock.deleteMany({ where: { resourceId } });
      await db.pitchRateRule.deleteMany({ where: { resourceId } });
      await db.pitchResourceSchedule.deleteMany({ where: { resourceId } });
      await db.pitchResource.deleteMany({ where: { id: resourceId } });
    }
    if (pitchCapabilityId)
      await db.placeCapability.deleteMany({ where: { id: pitchCapabilityId } });
    if (placeId) await db.place.deleteMany({ where: { id: placeId } });
    if (customerUserId) {
      await db.auditLog.deleteMany({ where: { actorUserId: customerUserId } });
      await db.user.delete({ where: { id: customerUserId } });
    }
    const fixtureUserIds = [appOwnerId, reviewerId].filter((id): id is string => id !== null);
    if (fixtureUserIds.length) await db.user.deleteMany({ where: { id: { in: fixtureUserIds } } });
    await db.$disconnect();
  }
});
