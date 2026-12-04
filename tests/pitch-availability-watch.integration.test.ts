import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PITCH_SLOT_RELEASED_TOPIC } from "@hooma/contracts/pitch";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PitchAvailabilityWatchService } from "../apps/api/src/modules/pitch/application/pitch-availability-watch.service.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PrismaPitchAvailabilityWatchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-availability-watch.repository.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import { expireDuePitchCashBookings } from "../apps/worker/src/pitch/pitch-booking-expiry.js";
import { expirePitchAvailabilityWatches } from "../apps/worker/src/pitch/pitch-availability-watch-expiry.js";
import { createPitchSlotReleasedHandler } from "../apps/worker/src/pitch/pitch-slot-released.js";
import { createPitchAvailabilityWatchNotifier } from "../apps/worker/src/notifications/pitch-availability-watch-notifier.js";

const db = getDatabaseClient();

async function createFixture(suffix: string) {
  const [owner, admin, customer, secondCustomer] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-watch-${suffix}`,
      name: `Pitch Watch ${suffix}`,
      address: "10 Watch Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Availability watch fixture",
          hourlyRateMinor: 12_000,
          currency: "TND",
          reviewedByUserId: admin.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Watch field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 12_000,
      currency: "TND",
    },
  });
  await db.pitchResourceSchedule.create({
    data: { resourceId: resource.id, weekday: "MONDAY", startMinute: 600, endMinute: 780 },
  });
  const now = new Date("2030-03-01T00:00:00.000Z");
  const bookings = new PitchBookingService(
    new PrismaPitchBookingRepository(db, new PrismaAuditWriter(db)),
    () => now,
  );
  const watches = new PitchAvailabilityWatchService(
    new PrismaPitchAvailabilityWatchRepository(db),
    () => now,
  );
  const startsAt = "2030-03-04T09:00:00.000Z";
  const endsAt = "2030-03-04T10:00:00.000Z";
  return {
    owner,
    admin,
    customer,
    secondCustomer,
    place,
    resource,
    bookings,
    watches,
    startsAt,
    endsAt,
    now,
    async cleanup() {
      const bookings = await db.pitchBooking.findMany({
        where: { resourceId: resource.id },
        select: { id: true },
      });
      await db.userNotification.deleteMany({ where: { contextId: place.id } });
      await db.outboxEvent.deleteMany({
        where: { aggregateId: { in: [place.id, resource.id, ...bookings.map(({ id }) => id)] } },
      });
      await db.pitchAvailabilityWatch.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchResource.delete({ where: { id: resource.id } });
      await db.place.delete({ where: { id: place.id } });
      await db.user.deleteMany({
        where: { id: { in: [owner.id, admin.id, customer.id, secondCustomer.id] } },
      });
    },
  };
}

async function createCashBooking(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  userId: string,
  idempotencyKey: string,
) {
  const request = { startsAt: fixture.startsAt, durationMinutes: 60 };
  const quote = await fixture.bookings.getQuote(fixture.place.id, fixture.resource.id, request);
  return fixture.bookings.createBooking(userId, fixture.place.id, fixture.resource.id, {
    ...request,
    idempotencyKey,
    paymentMethod: "CASH",
    expectedAmountMinor: quote.amountMinor,
    expectedCurrency: quote.currency,
  });
}

test("Pitch availability watches are idempotent and do not create booking holds", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-one`);
  try {
    const booking = await createCashBooking(
      fixture,
      fixture.customer.id,
      "6e42e2af-25d6-44ba-9ab8-30a4e5678198",
    );
    assert.equal(booking.kind, "CREATED");

    const first = await fixture.watches.subscribe(
      fixture.customer.id,
      fixture.place.id,
      fixture.resource.id,
      {
        startsAt: fixture.startsAt,
        endsAt: fixture.endsAt,
      },
    );
    const duplicate = await fixture.watches.subscribe(
      fixture.customer.id,
      fixture.place.id,
      fixture.resource.id,
      { startsAt: fixture.startsAt, endsAt: fixture.endsAt },
    );
    const otherCustomer = await fixture.watches.subscribe(
      fixture.secondCustomer.id,
      fixture.place.id,
      fixture.resource.id,
      { startsAt: fixture.startsAt, endsAt: fixture.endsAt },
    );

    assert.equal(first.kind, "CREATED");
    assert.equal(duplicate.kind, "IDEMPOTENT");
    assert.equal(duplicate.watch.id, first.watch.id);
    assert.notEqual(otherCustomer.watch.id, first.watch.id);
    assert.equal(
      await db.pitchAvailabilityWatch.count({ where: { resourceId: fixture.resource.id } }),
      2,
    );
    assert.equal(await db.pitchBooking.count({ where: { resourceId: fixture.resource.id } }), 1);
  } finally {
    await fixture.cleanup();
  }
});

test("availability-watch expiry processes a bounded batch and leaves closed watches alone", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-expiry`);
  try {
    const dueAt = new Date("2030-03-04T09:00:00.000Z");
    const startsAt = new Date("2030-03-04T09:00:00.000Z");
    const endsAt = new Date("2030-03-04T10:00:00.000Z");
    const expired = await db.pitchAvailabilityWatch.create({
      data: {
        userId: fixture.customer.id,
        resourceId: fixture.resource.id,
        startsAt,
        endsAt,
        expiresAt: dueAt,
      },
    });
    const secondExpired = await db.pitchAvailabilityWatch.create({
      data: {
        userId: fixture.secondCustomer.id,
        resourceId: fixture.resource.id,
        startsAt,
        endsAt,
        expiresAt: dueAt,
      },
    });
    const cancelled = await db.pitchAvailabilityWatch.create({
      data: {
        userId: fixture.owner.id,
        resourceId: fixture.resource.id,
        startsAt,
        endsAt,
        expiresAt: dueAt,
        cancelledAt: new Date("2030-03-01T00:00:00.000Z"),
      },
    });

    assert.deepEqual(await expirePitchAvailabilityWatches(db, dueAt, 1), { expiredWatches: 1 });
    assert.equal(
      await db.pitchAvailabilityWatch.count({
        where: { id: { in: [expired.id, secondExpired.id] }, expiredAt: { not: null } },
      }),
      1,
    );
    assert.equal(
      await db.pitchAvailabilityWatch
        .findUniqueOrThrow({ where: { id: cancelled.id } })
        .then((watch) => watch.expiredAt),
      null,
    );
    assert.deepEqual(await expirePitchAvailabilityWatches(db, dueAt, 1), { expiredWatches: 1 });
    assert.deepEqual(await expirePitchAvailabilityWatches(db, dueAt, 1), { expiredWatches: 0 });
  } finally {
    await fixture.cleanup();
  }
});

test("released-slot qualification rechecks the current operating schedule", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-schedule-change`);
  try {
    await createCashBooking(fixture, fixture.customer.id, "92382a6f-2381-4c56-ad93-f2a313ef22f7");
    const watch = await fixture.watches.subscribe(
      fixture.customer.id,
      fixture.place.id,
      fixture.resource.id,
      { startsAt: fixture.startsAt, endsAt: fixture.endsAt },
    );
    await db.pitchBooking.updateMany({
      where: { resourceId: fixture.resource.id },
      data: { status: "CANCELLED", cancelledAt: fixture.now, cancelReason: "TEST_RELEASE" },
    });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: fixture.resource.id } });

    await createPitchSlotReleasedHandler(
      db,
      createPitchAvailabilityWatchNotifier(),
      () => fixture.now,
    )({
      id: "schedule-changed-release",
      topic: PITCH_SLOT_RELEASED_TOPIC,
      payload: {
        resourceId: fixture.resource.id,
        placeId: fixture.place.id,
        startsAt: fixture.startsAt,
        endsAt: fixture.endsAt,
        availableAt: fixture.now.toISOString(),
      },
    });
    assert.equal(
      await db.pitchAvailabilityWatch
        .findUniqueOrThrow({ where: { id: watch.watch.id } })
        .then((row) => row.notifiedAt),
      null,
    );
    assert.equal(await db.userNotification.count({ where: { contextId: fixture.place.id } }), 0);
  } finally {
    await fixture.cleanup();
  }
});

test("released-slot qualification rechecks current pricing before notifying", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-price-change`);
  try {
    await createCashBooking(fixture, fixture.customer.id, "caf3ab1b-1361-4f3d-b1b8-02f29a6c8adc");
    const watch = await fixture.watches.subscribe(
      fixture.customer.id,
      fixture.place.id,
      fixture.resource.id,
      { startsAt: fixture.startsAt, endsAt: fixture.endsAt },
    );
    await db.pitchBooking.updateMany({
      where: { resourceId: fixture.resource.id },
      data: { status: "CANCELLED", cancelledAt: fixture.now, cancelReason: "TEST_RELEASE" },
    });
    await db.pitchResource.update({
      where: { id: fixture.resource.id },
      data: { baseRateMinor: null, currency: null },
    });

    await createPitchSlotReleasedHandler(
      db,
      createPitchAvailabilityWatchNotifier(),
      () => fixture.now,
    )({
      id: "pricing-changed-release",
      topic: PITCH_SLOT_RELEASED_TOPIC,
      payload: {
        resourceId: fixture.resource.id,
        placeId: fixture.place.id,
        startsAt: fixture.startsAt,
        endsAt: fixture.endsAt,
        availableAt: fixture.now.toISOString(),
      },
    });
    assert.equal(
      await db.pitchAvailabilityWatch
        .findUniqueOrThrow({ where: { id: watch.watch.id } })
        .then((row) => row.notifiedAt),
      null,
    );
    assert.equal(await db.userNotification.count({ where: { contextId: fixture.place.id } }), 0);
  } finally {
    await fixture.cleanup();
  }
});

test("released-slot notifications continue in bounded pages until every watcher is notified", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-page`);
  const extraUserIds = Array.from(
    { length: 501 },
    (_, index) => `pitch-watch-page-${Date.now()}-${index}`,
  );
  try {
    await db.user.createMany({ data: extraUserIds.map((id) => ({ id })) });
    await db.pitchAvailabilityWatch.createMany({
      data: extraUserIds.map((userId) => ({
        userId,
        resourceId: fixture.resource.id,
        startsAt: new Date(fixture.startsAt),
        endsAt: new Date(fixture.endsAt),
        expiresAt: new Date(fixture.startsAt),
      })),
    });

    const handler = createPitchSlotReleasedHandler(
      db,
      createPitchAvailabilityWatchNotifier(),
      () => fixture.now,
    );
    const initialEvent = {
      id: "release-page-initial",
      topic: PITCH_SLOT_RELEASED_TOPIC,
      payload: {
        resourceId: fixture.resource.id,
        placeId: fixture.place.id,
        startsAt: fixture.startsAt,
        endsAt: fixture.endsAt,
        availableAt: fixture.now.toISOString(),
      },
    };
    await handler(initialEvent);

    const firstPageCount = await db.userNotification.count({
      where: { type: "PITCH_SLOT_AVAILABLE", contextId: fixture.place.id },
    });
    const continuation = await db.outboxEvent.findFirst({
      where: { topic: PITCH_SLOT_RELEASED_TOPIC, aggregateId: fixture.resource.id },
    });
    assert.equal(firstPageCount, 500);
    assert.ok(continuation);
    await handler({
      id: continuation.id,
      topic: continuation.topic,
      payload: continuation.payload,
    });
    assert.equal(
      await db.userNotification.count({
        where: { type: "PITCH_SLOT_AVAILABLE", contextId: fixture.place.id },
      }),
      501,
    );
  } finally {
    await fixture.cleanup();
    await db.user.deleteMany({ where: { id: { in: extraUserIds } } });
  }
});

test("Cash deadline release notifies every matching watcher once through Outbox", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-release`);
  try {
    const booking = await createCashBooking(
      fixture,
      fixture.customer.id,
      "c7c2639a-edf3-444a-883c-1f7eb4c39088",
    );
    assert.equal(booking.kind, "CREATED");
    await fixture.watches.subscribe(fixture.customer.id, fixture.place.id, fixture.resource.id, {
      startsAt: fixture.startsAt,
      endsAt: fixture.endsAt,
    });
    await fixture.watches.subscribe(
      fixture.secondCustomer.id,
      fixture.place.id,
      fixture.resource.id,
      { startsAt: fixture.startsAt, endsAt: fixture.endsAt },
    );

    const deadline = new Date(new Date(fixture.startsAt).getTime() - 24 * 60 * 60 * 1000);
    const expired = await expireDuePitchCashBookings(db, deadline);
    assert.equal(expired.expiredBookings, 1);
    assert.equal(booking.kind === "CREATED" && booking.booking.paymentStatus, "UNPAID");

    const release = await db.outboxEvent.findFirst({
      where: { topic: PITCH_SLOT_RELEASED_TOPIC, aggregateId: fixture.resource.id },
    });
    assert.ok(release);
    const handle = createPitchSlotReleasedHandler(
      db,
      createPitchAvailabilityWatchNotifier(),
      () => deadline,
    );
    const event = { id: release.id, topic: release.topic, payload: release.payload };
    await handle(event);
    await handle(event);

    assert.equal(
      await db.userNotification.count({
        where: { type: "PITCH_SLOT_AVAILABLE", contextId: fixture.place.id },
      }),
      2,
    );
    assert.equal(
      await db.pitchAvailabilityWatch.count({
        where: { resourceId: fixture.resource.id, notifiedAt: { not: null } },
      }),
      2,
    );
  } finally {
    await fixture.cleanup();
  }
});

test("owner cancellation of a field block releases and notifies its matching watcher", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-block`);
  try {
    const block = await db.pitchScheduleBlock.create({
      data: {
        resourceId: fixture.resource.id,
        startsAt: new Date(fixture.startsAt),
        endsAt: new Date(fixture.endsAt),
        reason: "OWNER_BLOCK",
      },
    });
    const watch = await fixture.watches.subscribe(
      fixture.customer.id,
      fixture.place.id,
      fixture.resource.id,
      {
        startsAt: fixture.startsAt,
        endsAt: fixture.endsAt,
      },
    );

    const schedules = new PrismaPitchScheduleRepository(db, new PrismaAuditWriter(db));
    const cancelled = await schedules.cancelScheduleBlock(
      fixture.owner.id,
      fixture.place.id,
      fixture.resource.id,
      block.id,
    );
    assert.equal(cancelled.kind, "SAVED");
    const release = await db.outboxEvent.findFirst({
      where: { topic: PITCH_SLOT_RELEASED_TOPIC, aggregateId: fixture.resource.id },
    });
    assert.ok(release);

    const event = { id: release.id, topic: release.topic, payload: release.payload };
    const notifier = createPitchAvailabilityWatchNotifier();
    const notificationCount = () =>
      db.userNotification.count({
        where: { type: "PITCH_SLOT_AVAILABLE", contextId: fixture.place.id },
      });
    const persistedWatch = () =>
      db.pitchAvailabilityWatch.findUniqueOrThrow({ where: { id: watch.watch.id } });
    const failing = createPitchSlotReleasedHandler(
      db,
      {
        async writeInTransaction(tx, input) {
          await notifier.writeInTransaction(tx, input);
          throw new Error("notification batch failed after insertion");
        },
      },
      () => fixture.now,
    );
    await assert.rejects(failing(event), /notification batch failed after insertion/);
    assert.equal(await notificationCount(), 0);
    assert.equal((await persistedWatch()).notifiedAt, null);

    const handle = createPitchSlotReleasedHandler(db, notifier, () => fixture.now);
    await handle(event);
    await handle(event);
    assert.equal(await notificationCount(), 1);
    assert.equal((await persistedWatch()).notifiedAt?.toISOString(), fixture.now.toISOString());
  } finally {
    await fixture.cleanup();
  }
});

test("a release event does not notify watchers after the slot is rebooked", async () => {
  const fixture = await createFixture(`${Date.now().toString(36)}-stale`);
  try {
    const first = await createCashBooking(
      fixture,
      fixture.customer.id,
      "585a3c6f-a9ab-4f02-8dc8-88c33fe6c5a1",
    );
    assert.equal(first.kind, "CREATED");
    await fixture.watches.subscribe(
      fixture.secondCustomer.id,
      fixture.place.id,
      fixture.resource.id,
      {
        startsAt: fixture.startsAt,
        endsAt: fixture.endsAt,
      },
    );
    const deadline = new Date(new Date(fixture.startsAt).getTime() - 24 * 60 * 60 * 1000);
    await expireDuePitchCashBookings(db, deadline);
    const release = await db.outboxEvent.findFirst({
      where: { topic: PITCH_SLOT_RELEASED_TOPIC, aggregateId: fixture.resource.id },
    });
    assert.ok(release);
    const replacement = await createCashBooking(
      fixture,
      fixture.customer.id,
      "34d74793-99b1-4200-8715-bce5a32c9bb1",
    );
    assert.equal(replacement.kind, "CREATED");
    await createPitchSlotReleasedHandler(
      db,
      createPitchAvailabilityWatchNotifier(),
      () => deadline,
    )({
      id: release.id,
      topic: release.topic,
      payload: release.payload,
    });
    assert.equal(await db.userNotification.count({ where: { type: "PITCH_SLOT_AVAILABLE" } }), 0);
    assert.equal(
      await db.pitchAvailabilityWatch.count({
        where: { resourceId: fixture.resource.id, notifiedAt: { not: null } },
      }),
      0,
    );
  } finally {
    await fixture.cleanup();
  }
});
