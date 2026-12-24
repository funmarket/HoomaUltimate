import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchScheduleError } from "../apps/api/src/modules/pitch/application/pitch-schedule.error.js";
import { PitchScheduleService } from "../apps/api/src/modules/pitch/application/pitch-schedule.service.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";

const db = getDatabaseClient();

test("phone reservations need no pricing or hours, never overlap, and serialise under concurrency", async () => {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  // Deliberately minimal: no timezone, base rate or opening hours. The server stores absolute
  // instants, so optional online-booking configuration must not block a phone reservation.
  const place = await db.place.create({
    data: {
      slug: `pitch-phone-${suffix}`,
      name: `Phone Reservation ${suffix}`,
      address: "3 Phone Road",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Phone reservation fixture",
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
      name: "Phone field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
    },
  });
  const access: PlatformAdminAccessPort = {
    async isPlatformAdmin(userId) {
      return userId === admin.id;
    },
    async requirePlatformAdmin() {},
    async can() {
      return true;
    },
    async requireCapability() {},
  };
  const audit = new PrismaAuditWriter(db);
  const schedules = new PitchScheduleService(
    new PrismaPitchScheduleRepository(db, audit),
    new PlaceService(new PrismaPlaceRepository(db, audit), access, {
      resolve: async (value) => value,
    }),
    access,
  );
  const phone = (startsAt: string, endsAt: string) =>
    schedules.createBlock(owner.id, place.id, resource.id, {
      startsAt,
      endsAt,
      reason: "PHONE_RESERVATION",
    });

  try {
    const first = await phone("2030-03-04T18:00:00.000Z", "2030-03-04T19:00:00.000Z");
    assert.equal(first.length, 1);

    // Overlap (partial, contained, containing) is refused with a clear 409.
    for (const [startsAt, endsAt] of [
      ["2030-03-04T18:30:00.000Z", "2030-03-04T19:30:00.000Z"],
      ["2030-03-04T18:15:00.000Z", "2030-03-04T18:45:00.000Z"],
      ["2030-03-04T17:00:00.000Z", "2030-03-04T20:00:00.000Z"],
    ] as const) {
      await assert.rejects(
        phone(startsAt, endsAt),
        (error: unknown) =>
          error instanceof PitchScheduleError &&
          error.statusCode === 409 &&
          error.code === "PITCH_SCHEDULE_BLOCK_CONFLICT",
      );
    }

    // Back-to-back intervals are half-open and remain allowed.
    assert.equal((await phone("2030-03-04T19:00:00.000Z", "2030-03-04T20:00:00.000Z")).length, 2);

    // Cancelling releases the time for a new reservation (history keeps the cancelled row).
    const blockId = first[0]!.id;
    await schedules.cancelBlock(owner.id, place.id, resource.id, blockId);
    const renewed = await phone("2030-03-04T18:00:00.000Z", "2030-03-04T19:00:00.000Z");
    assert.equal(renewed.filter((block) => !block.cancelledAt).length, 2);

    // Concurrent overlapping writers: exactly one wins, the rest are refused.
    const raced = await Promise.allSettled(
      Array.from({ length: 6 }, (_, index) =>
        phone(
          `2030-03-05T18:${String(index * 5).padStart(2, "0")}:00.000Z`,
          "2030-03-05T19:30:00.000Z",
        ),
      ),
    );
    assert.equal(raced.filter((result) => result.status === "fulfilled").length, 1);
    for (const result of raced) {
      if (result.status === "rejected") {
        assert.ok(result.reason instanceof PitchScheduleError);
        assert.equal(result.reason.code, "PITCH_SCHEDULE_BLOCK_CONFLICT");
      }
    }
    assert.equal(
      await db.pitchScheduleBlock.count({
        where: {
          resourceId: resource.id,
          cancelledAt: null,
          startsAt: { gte: new Date("2030-03-05T00:00:00.000Z") },
        },
      }),
      1,
    );

    // Authorization is unchanged: a non-owner cannot record one.
    await assert.rejects(
      schedules.createBlock(admin.id, place.id, resource.id, {
        startsAt: "2030-03-06T18:00:00.000Z",
        endsAt: "2030-03-06T19:00:00.000Z",
        reason: "PHONE_RESERVATION",
      }),
      (error: unknown) => error instanceof PitchScheduleError && error.statusCode === 403,
    );
  } finally {
    await db.auditLog.deleteMany({ where: { metadata: { path: ["placeId"], equals: place.id } } });
    await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.deleteMany({ where: { id: resource.id } });
    await db.placeCapability.deleteMany({ where: { placeId: place.id } });
    await db.placeOwnership.deleteMany({ where: { placeId: place.id } });
    await db.place.deleteMany({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id] } } });
    await db.$disconnect();
  }
});
