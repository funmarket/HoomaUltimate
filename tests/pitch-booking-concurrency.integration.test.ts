import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchBookingError } from "../apps/api/src/modules/pitch/application/pitch-booking.error.js";
import { PitchBookingService } from "../apps/api/src/modules/pitch/application/pitch-booking.service.js";
import { PrismaPitchBookingRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-booking.repository.js";
import { PrismaEventPitchLinkReader } from "../apps/api/src/modules/events/infrastructure/prisma-event-pitch-link.reader.js";
import { PrismaPitchResourceRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-resource.repository.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";

const db = getDatabaseClient();

test("Pitch booking serializes with owner schedule, block, slot-size, and archive mutations", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const [owner, admin, booker] = await Promise.all(
    Array.from({ length: 3 }, () => db.user.create({ data: {} })),
  );
  const place = await db.place.create({
    data: {
      slug: `pitch-lock-${suffix}`,
      name: `Pitch Lock ${suffix}`,
      address: "1 Lock Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      submissionOrigin: "OWNER",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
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
      name: "Lock test field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      slotDurationMinutes: 60,
      baseRateMinor: 0,
      currency: "TND",
    },
  });
  const auditWriter = new PrismaAuditWriter(db);
  const bookings = new PitchBookingService(
    new PrismaPitchBookingRepository(db, auditWriter, new PrismaEventPitchLinkReader(db)),
    () => new Date("2030-03-01T00:00:00Z"),
  );
  const schedules = new PrismaPitchScheduleRepository(db, auditWriter);
  const resources = new PrismaPitchResourceRepository(db, auditWriter);
  const bookingInput = (startsAt: string, idempotencyKey: string) => ({
    startsAt,
    durationMinutes: 60,
    idempotencyKey,
    callbackPhone: "+21620123456",
    expectedAmountMinor: 0,
    expectedCurrency: "TND" as const,
  });

  try {
    await db.pitchResourceSchedule.create({
      data: { resourceId: resource.id, weekday: "MONDAY", startMinute: 600, endMinute: 780 },
    });
    const confirmed = await bookings.createBooking(
      booker.id,
      place.id,
      resource.id,
      bookingInput("2030-03-04T09:00:00.000Z", "c5eec3cc-49f3-47b6-99cf-39e744366c96"),
    );
    assert.equal(confirmed.kind, "CREATED");

    const conflictingBlock = await schedules.createScheduleBlock(owner.id, place.id, resource.id, {
      startsAt: "2030-03-04T09:00:00.000Z",
      endsAt: "2030-03-04T10:00:00.000Z",
      reason: "MAINTENANCE",
    });
    assert.equal(conflictingBlock.kind, "ACTIVE_BOOKING_CONFLICT");
    const conflictingSchedule = await schedules.replaceResourceSchedule(
      owner.id,
      place.id,
      resource.id,
      [],
    );
    assert.equal(conflictingSchedule.kind, "ACTIVE_BOOKING_CONFLICT");
    const conflictingSlotSize = await resources.update(owner.id, place.id, resource.id, {
      slotDurationMinutes: 90,
    });
    assert.equal(conflictingSlotSize.kind, "ACTIVE_BOOKING_CONFLICT");
    const conflictingArchive = await resources.archive(owner.id, place.id, resource.id);
    assert.equal(conflictingArchive.kind, "ACTIVE_BOOKING_CONFLICT");

    const contestedStart = "2030-03-04T10:00:00.000Z";
    const race = await Promise.allSettled([
      bookings.createBooking(
        booker.id,
        place.id,
        resource.id,
        bookingInput(contestedStart, "e509ecf8-cdd2-41de-80d0-568e66b14bde"),
      ),
      schedules.createScheduleBlock(owner.id, place.id, resource.id, {
        startsAt: contestedStart,
        endsAt: "2030-03-04T11:00:00.000Z",
        reason: "MAINTENANCE",
      }),
    ]);
    const bookingWon = race[0]!.status === "fulfilled";
    if (bookingWon) {
      assert.equal(race[0]!.status, "fulfilled");
      assert.equal(race[1]!.status, "fulfilled");
      if (race[0]!.status === "fulfilled") assert.equal(race[0]!.value.kind, "CREATED");
      if (race[1]!.status === "fulfilled")
        assert.equal(race[1]!.value.kind, "ACTIVE_BOOKING_CONFLICT");
    } else {
      assert.equal(race[0]!.status, "rejected");
      assert.equal(race[1]!.status, "fulfilled");
      if (race[0]!.status === "rejected") {
        assert.ok(race[0]!.reason instanceof PitchBookingError);
        assert.equal(race[0]!.reason.code, "PITCH_SLOT_UNAVAILABLE");
      }
      if (race[1]!.status === "fulfilled") assert.equal(race[1]!.value.kind, "SAVED");
    }
    const [overlappingBookings, overlappingBlocks] = await Promise.all([
      db.pitchBooking.count({
        where: {
          resourceId: resource.id,
          status: "ACTIVE",
          startsAt: { lt: new Date("2030-03-04T11:00:00.000Z") },
          endsAt: { gt: new Date(contestedStart) },
        },
      }),
      db.pitchScheduleBlock.count({
        where: {
          resourceId: resource.id,
          cancelledAt: null,
          startsAt: { lt: new Date("2030-03-04T11:00:00.000Z") },
          endsAt: { gt: new Date(contestedStart) },
        },
      }),
    ]);
    assert.equal(overlappingBookings + overlappingBlocks, 1);
  } finally {
    await db.auditLog.deleteMany({ where: { actorUserId: { in: [owner.id, booker.id] } } });
    await db.pitchBooking.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchRateRule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id, booker.id] } } });
  }
});
