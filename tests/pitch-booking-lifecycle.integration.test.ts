import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PrismaEventPitchLinkReader } from "../apps/api/src/modules/events/infrastructure/prisma-event-pitch-link.reader.js";
import { closeEndedPitchBookings } from "../apps/worker/src/pitch/pitch-booking-close.js";

const db = getDatabaseClient();
const repository = () =>
  new PrismaPitchBookingRepository(
    db,
    new PrismaAuditWriter(db),
    new PrismaEventPitchLinkReader(db),
  );
const serviceAt = (now: string) => new PitchBookingService(repository(), () => new Date(now));
const code = (expected: string) => (error: unknown) =>
  error instanceof Error && "code" in error && error.code === expected;

async function createFixture() {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const [owner, admin, customer, stranger] = await Promise.all(
    Array.from({ length: 4 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-lifecycle-${suffix}`,
      name: `Pitch Lifecycle ${suffix}`,
      address: "10 Lifecycle Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Lifecycle fixture",
          hourlyRateMinor: 0,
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
      name: "Lifecycle field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  await db.pitchResourceSchedule.create({
    data: { resourceId: resource.id, weekday: "MONDAY", startMinute: 600, endMinute: 780 },
  });
  let keyCounter = 0;
  const key = () => `0f1c2d3e-4a5b-4c6d-8e7f-${String(++keyCounter).padStart(12, "0")}`;
  return {
    owner: owner!,
    customer: customer!,
    stranger: stranger!,
    place,
    resource,
    book(
      service: PitchBookingService,
      startsAt: string,
      overrides: { callbackPhone?: unknown; userId?: string } = {},
    ) {
      return service.createBooking(overrides.userId ?? customer!.id, place.id, resource.id, {
        startsAt,
        durationMinutes: 60,
        idempotencyKey: key(),
        callbackPhone: "callbackPhone" in overrides ? overrides.callbackPhone : "+21620123456",
        expectedAmountMinor: 0,
        expectedCurrency: "TND",
      } as never);
    },
    async cleanup() {
      const bookings = await db.pitchBooking.findMany({
        where: { resourceId: resource.id },
        select: { id: true },
      });
      const ids = bookings.map(({ id }) => id);
      await db.pitchNoShowWarning.deleteMany({ where: { bookingId: { in: ids } } });
      await db.outboxEvent.deleteMany({
        where: { aggregateId: { in: [place.id, resource.id, ...ids] } },
      });
      await db.auditLog.deleteMany({ where: { entityId: { in: [...ids, place.id] } } });
      await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
      await db.pitchResource.delete({ where: { id: resource.id } });
      await db.place.delete({ where: { id: place.id } });
      await db.user.deleteMany({
        where: { id: { in: [owner!.id, admin!.id, customer!.id, stranger!.id] } },
      });
    },
  };
}

const SLOTS = [
  "2030-03-04T09:00:00.000Z",
  "2030-03-04T10:00:00.000Z",
  "2030-03-04T11:00:00.000Z",
  "2030-03-11T09:00:00.000Z",
];

test("a callback phone is mandatory, validated and stored normalised", async () => {
  const fixture = await createFixture();
  try {
    const service = serviceAt("2030-03-01T00:00:00.000Z");
    for (const callbackPhone of [undefined, "", "   ", "abc", "12345", "+216 20 ab 456"]) {
      await assert.rejects(
        fixture.book(service, SLOTS[0]!, { callbackPhone }),
        `phone ${JSON.stringify(callbackPhone)} must not create a booking`,
      );
    }
    assert.equal(await db.pitchBooking.count({ where: { resourceId: fixture.resource.id } }), 0);
    const created = await fixture.book(service, SLOTS[0]!, { callbackPhone: "+216 20 (123) 456" });
    assert.equal(created.kind, "CREATED");
    const row = await db.pitchBooking.findFirstOrThrow({
      where: { resourceId: fixture.resource.id },
    });
    assert.equal(row.callbackPhone, "+21620123456");
  } finally {
    await fixture.cleanup();
  }
});

test("a customer holds at most three unconfirmed reservations; confirming one frees a hold", async () => {
  const fixture = await createFixture();
  try {
    const service = serviceAt("2030-03-01T00:00:00.000Z");
    const holds = [];
    for (const slot of SLOTS.slice(0, 3)) {
      const created = await fixture.book(service, slot);
      assert.equal(created.kind, "CREATED");
      if (created.kind === "CREATED") holds.push(created.booking.id);
    }
    await assert.rejects(
      fixture.book(service, SLOTS[3]!),
      code("PITCH_UNCONFIRMED_LIMIT_REACHED"),
      "the fourth unconfirmed hold is refused",
    );
    await service.confirmBooking(fixture.owner.id, holds[0]!);
    const afterConfirm = await fixture.book(service, SLOTS[3]!);
    assert.equal(afterConfirm.kind, "CREATED", "a confirmed reservation no longer counts");
    await service.cancelBooking(fixture.customer.id, holds[1]!, {});
    assert.equal(
      await db.pitchBooking.count({
        where: { resourceId: fixture.resource.id, status: "ACTIVE", confirmedAt: null },
      }),
      2,
      "cancelled holds are released",
    );
  } finally {
    await fixture.cleanup();
  }
});

test("only the right person may confirm or cancel, and only inside the allowed window", async () => {
  const fixture = await createFixture();
  try {
    const before = serviceAt("2030-03-01T00:00:00.000Z");
    const created = await fixture.book(before, SLOTS[0]!);
    assert.ok(created.kind === "CREATED");
    const id = created.booking.id;
    await assert.rejects(
      before.confirmBooking(fixture.stranger.id, id),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    await assert.rejects(
      before.cancelBooking(fixture.stranger.id, id, {}),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    await assert.rejects(
      before.markNoShow(fixture.owner.id, id),
      code("PITCH_BOOKING_NO_SHOW_NOT_ALLOWED"),
    );

    const duringGame = serviceAt("2030-03-04T09:30:00.000Z");
    await assert.rejects(
      duringGame.cancelBooking(fixture.customer.id, id, {}),
      code("PITCH_BOOKING_NOT_CANCELLABLE"),
      "the customer cannot cancel once the game has started",
    );
    const afterGame = serviceAt("2030-03-04T10:00:00.000Z");
    await assert.rejects(
      afterGame.cancelBooking(fixture.owner.id, id, {}),
      code("PITCH_BOOKING_NOT_CANCELLABLE"),
      "nothing is cancellable after the game has ended",
    );
    await assert.rejects(
      afterGame.confirmBooking(fixture.owner.id, id),
      code("PITCH_BOOKING_NOT_CONFIRMABLE"),
    );
  } finally {
    await fixture.cleanup();
  }
});

test("an owner-reported no-show shows a yellow card for 28 days, never from venue inaction", async () => {
  const fixture = await createFixture();
  try {
    const service = serviceAt("2030-03-01T00:00:00.000Z");
    const confirmedBooking = await fixture.book(service, SLOTS[0]!);
    const neverConfirmed = await fixture.book(service, SLOTS[1]!);
    assert.ok(confirmedBooking.kind === "CREATED" && neverConfirmed.kind === "CREATED");
    await service.confirmBooking(fixture.owner.id, confirmedBooking.booking.id);

    // The worker closes both games after they end: confirmed completes, unconfirmed is venue-never-confirmed.
    await closeEndedPitchBookings(db, new Date("2030-03-04T12:00:00.000Z"));
    assert.equal(
      (await db.pitchBooking.findUniqueOrThrow({ where: { id: confirmedBooking.booking.id } }))
        .status,
      "COMPLETED",
    );
    assert.equal(
      (await db.pitchBooking.findUniqueOrThrow({ where: { id: neverConfirmed.booking.id } }))
        .cancelReason,
      "VENUE_NEVER_CONFIRMED",
    );

    const reportAt = "2030-03-04T12:00:00.000Z";
    const reporter = serviceAt(reportAt);
    await assert.rejects(
      reporter.markNoShow(fixture.stranger.id, confirmedBooking.booking.id),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    await assert.rejects(
      reporter.markNoShow(fixture.owner.id, neverConfirmed.booking.id),
      code("PITCH_BOOKING_NO_SHOW_NOT_ALLOWED"),
      "an unconfirmed reservation never produces a customer no-show",
    );
    assert.equal((await reporter.getCustomerStanding(fixture.customer.id)).noShowWarning, null);

    assert.equal(
      (await reporter.markNoShow(fixture.owner.id, confirmedBooking.booking.id)).kind,
      "NO_SHOW_RECORDED",
    );
    await assert.rejects(
      reporter.markNoShow(fixture.owner.id, confirmedBooking.booking.id),
      code("PITCH_BOOKING_NO_SHOW_NOT_ALLOWED"),
      "one reservation yields one yellow card",
    );

    const ownerView = await reporter.getBookingForViewer(
      fixture.owner.id,
      confirmedBooking.booking.id,
    );
    assert.ok(ownerView.viewerRole === "OWNER");
    assert.ok(ownerView.customerNoShowWarning, "the venue owner sees the customer's warning");
    const customerView = await reporter.getBookingForViewer(
      fixture.customer.id,
      confirmedBooking.booking.id,
    );
    assert.equal(
      "customerNoShowWarning" in customerView,
      false,
      "the warning is never part of the customer's own booking read",
    );

    const issuedAt = new Date(reportAt).getTime();
    const day = 24 * 60 * 60 * 1000;
    const standing = (offsetMs: number) =>
      serviceAt(new Date(issuedAt + offsetMs).toISOString()).getCustomerStanding(
        fixture.customer.id,
      );
    const active = await standing(1);
    assert.deepEqual(active.noShowWarning && active.noShowWarning.reason, "PREVIOUS_NO_SHOW");
    assert.equal(active.noShowWarning?.expiresAt, new Date(issuedAt + 28 * day).toISOString());
    assert.ok(
      (await standing(28 * day - 1)).noShowWarning,
      "still visible one millisecond before 28 days",
    );
    assert.equal((await standing(28 * day)).noShowWarning, null, "gone at exactly 28 days");
    assert.equal((await standing(60 * day)).noShowWarning, null);

    // Player Card reader: same authority, answered per user for Play; expiry matches the standing read.
    const holders = (offsetMs: number) =>
      serviceAt(new Date(issuedAt + offsetMs).toISOString()).playersWithActiveNoShowWarning([
        fixture.customer.id,
        fixture.stranger.id,
      ]);
    assert.deepEqual([...(await holders(1))], [fixture.customer.id]);
    assert.equal((await holders(28 * day)).size, 0, "the reader expires with the warning");
    assert.equal(
      (await serviceAt(reportAt).playersWithActiveNoShowWarning([])).size,
      0,
      "an empty request reads nothing",
    );

    assert.ok(
      ownerView.allowedActions.includes("WITHDRAW_NO_SHOW"),
      "the owner is offered to withdraw an active warning",
    );
    await assert.rejects(
      reporter.withdrawNoShow(fixture.stranger.id, confirmedBooking.booking.id),
      code("PITCH_BOOKING_NOT_FOUND"),
    );
    assert.equal(
      (await reporter.withdrawNoShow(fixture.owner.id, confirmedBooking.booking.id)).kind,
      "NO_SHOW_WITHDRAWN",
    );
    assert.equal((await reporter.getCustomerStanding(fixture.customer.id)).noShowWarning, null);
    assert.equal(
      (await reporter.playersWithActiveNoShowWarning([fixture.customer.id])).size,
      0,
      "a withdrawn warning leaves the Player Card",
    );
    await assert.rejects(
      reporter.withdrawNoShow(fixture.owner.id, confirmedBooking.booking.id),
      code("PITCH_BOOKING_NO_SHOW_NOT_ALLOWED"),
      "a warning is withdrawn once",
    );
    await assert.rejects(
      reporter.markNoShow(fixture.owner.id, confirmedBooking.booking.id),
      code("PITCH_BOOKING_NO_SHOW_NOT_ALLOWED"),
      "a withdrawn warning is not re-issued for the same reservation",
    );
    const afterView = await reporter.getBookingForViewer(
      fixture.owner.id,
      confirmedBooking.booking.id,
    );
    assert.equal(afterView.allowedActions.includes("WITHDRAW_NO_SHOW"), false);
  } finally {
    await fixture.cleanup();
  }
});
