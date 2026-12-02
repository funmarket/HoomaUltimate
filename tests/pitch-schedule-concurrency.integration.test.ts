import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchScheduleError } from "../apps/api/src/modules/pitch/application/pitch-schedule.error.js";
import { PitchScheduleService } from "../apps/api/src/modules/pitch/application/pitch-schedule.service.js";
import { PrismaPitchScheduleRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-schedule.repository.js";
import { PitchResourceService } from "../apps/api/src/modules/pitch/application/pitch-resource.service.js";
import { PrismaPitchResourceRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-resource.repository.js";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";

const db = getDatabaseClient();

test("resource archival serializes with dated blocks through the shared resource lock", async () => {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-schedule-race-${suffix}`,
      name: `Schedule Race ${suffix}`,
      address: "11 Lock Road",
      countryCode: "US",
      timezone: "America/New_York",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Approved Pitch schedule race",
          hourlyRateMinor: 55_000,
          currency: "USD",
          reviewedByUserId: admin.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const resource = await db.pitchResource.create({
    data: {
      pitchCapabilityId: place.capabilities[0]!.id,
      name: "Concurrent field",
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
  const placeService = new PlaceService(new PrismaPlaceRepository(db, audit), access, {
    resolve: async (value) => value,
  });
  const scheduleService = new PitchScheduleService(
    new PrismaPitchScheduleRepository(db, audit),
    placeService,
    access,
  );
  const resourceService = new PitchResourceService(
    new PrismaPitchResourceRepository(db, audit),
    placeService,
    access,
  );

  try {
    const results = await Promise.allSettled([
      scheduleService.createBlock(owner.id, place.id, resource.id, {
        startsAt: "2031-05-06T13:00:00.000Z",
        endsAt: "2031-05-06T14:00:00.000Z",
        reason: "MAINTENANCE",
      }),
      resourceService.archiveResource(owner.id, place.id, resource.id),
    ]);
    assert.equal(results[1]!.status, "fulfilled");
    if (results[0]!.status === "rejected") {
      assert.ok(results[0]!.reason instanceof PitchScheduleError);
      assert.equal((results[0]!.reason as PitchScheduleError).statusCode, 409);
    }
    const archived = await db.pitchResource.findUniqueOrThrow({
      where: { id: resource.id },
      select: { archivedAt: true },
    });
    assert.ok(archived.archivedAt);
    const blockCount = await db.pitchScheduleBlock.count({ where: { resourceId: resource.id } });
    assert.ok(blockCount === 0 || blockCount === 1);
  } finally {
    await db.pitchScheduleBlock.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResource.delete({ where: { id: resource.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id] } } });
  }
});
