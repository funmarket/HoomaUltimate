import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PitchRateError } from "../apps/api/src/modules/pitch/application/pitch-rate.error.js";
import { PitchRateService } from "../apps/api/src/modules/pitch/application/pitch-rate.service.js";
import { PrismaPitchRateRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-rate.repository.js";
import { PrismaPitchRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch.repository.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";

const db = getDatabaseClient();

test("verified Pitch owners manage resource rates and admins remain view-only", async () => {
  const suffix = Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-rates-${suffix}`,
      name: `Pitch Rates ${suffix}`,
      address: "20 Rate Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Approved Pitch rate test",
          hourlyRateMinor: 40_000,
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
      name: "Rate test field",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
    },
  });
  const additionalResources = await Promise.all(
    ["Active field without pricing", "Archived field"].map((name, index) =>
      db.pitchResource.create({
        data: {
          pitchCapabilityId: place.capabilities[0]!.id,
          name,
          format: "FIVE_V_FIVE",
          surfaceType: "ARTIFICIAL_TURF",
          environment: "OUTDOOR",
          sortOrder: index + 1,
          archivedAt: index ? new Date() : null,
        },
      }),
    ),
  );
  const unpriced = additionalResources[0]!;
  await db.pitchResourceSchedule.create({
    data: {
      resourceId: unpriced.id,
      weekday: "SATURDAY",
      startMinute: 480,
      endMinute: 600,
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
  const service = new PitchRateService(
    new PrismaPitchRateRepository(db, audit),
    placeService,
    access,
  );

  try {
    const initial = await service.getPricing(owner.id, place.id, resource.id);
    assert.equal(initial.baseRateMinor, null);
    assert.equal(initial.currency, null);
    assert.deepEqual(initial.rules, []);
    assert.equal(initial.slotDurationMinutes, resource.slotDurationMinutes);
    assert.match(initial.revision, /^[0-9a-f]{64}$/);
    const updated = await service.updatePricing(owner.id, place.id, resource.id, {
      baseRateMinor: 12_345,
      currency: "TND",
      rules: [{ weekday: "SATURDAY", startMinute: 600, endMinute: 720, priceMinor: 10_500 }],
    });
    assert.equal(updated.baseRateMinor, 12_345);
    assert.equal(updated.currency, "TND");
    assert.deepEqual(
      updated.rules.map(({ weekday, startMinute, endMinute, priceMinor }) => ({
        weekday,
        startMinute,
        endMinute,
        priceMinor,
      })),
      [{ weekday: "SATURDAY", startMinute: 600, endMinute: 720, priceMinor: 10_500 }],
    );
    const publicPitch = await new PrismaPitchRepository(db, audit).getApprovedByPlace(place.id);
    assert.deepEqual(publicPitch?.resources, [
      {
        resourceId: resource.id,
        name: resource.name,
        hasOpeningHours: false,
        hasCompleteSlot: false,
        slotDurationMinutes: resource.slotDurationMinutes,
        hasPrice: true,
      },
      {
        resourceId: unpriced.id,
        name: unpriced.name,
        hasOpeningHours: true,
        hasCompleteSlot: true,
        slotDurationMinutes: unpriced.slotDurationMinutes,
        hasPrice: false,
      },
    ]);
    assert.deepEqual(publicPitch?.resourcePricing, {
      activeResourceCount: 2,
      rates: [
        {
          resourceId: resource.id,
          name: "Rate test field",
          amountMinor: 10_500,
          currency: "TND",
        },
      ],
      startingRate: { amountMinor: 10_500, currency: "TND" },
    });
    await assert.rejects(
      db.pitchResource.update({
        where: { id: resource.id },
        data: { baseRateMinor: null, currency: "TND" },
      }),
    );
    assert.equal((await service.getPricing(admin.id, place.id, resource.id)).baseRateMinor, 12_345);
    await assert.rejects(
      service.updatePricing(admin.id, place.id, resource.id, {
        baseRateMinor: 13_000,
        currency: "TND",
        rules: [],
      }),
      (error: unknown) => error instanceof PitchRateError && error.statusCode === 403,
    );
    await assert.rejects(
      service.updatePricing(outsider.id, place.id, resource.id, {
        baseRateMinor: 13_000,
        currency: "TND",
        rules: [],
      }),
      (error: unknown) => error instanceof PitchRateError && error.statusCode === 403,
    );
    await assert.rejects(
      service.updatePricing(owner.id, place.id, resource.id, {
        baseRateMinor: null,
        currency: null,
        rules: [{ weekday: "MONDAY", startMinute: 0, endMinute: 60, priceMinor: 100 }],
      }),
      (error: unknown) => error instanceof PitchRateError && error.statusCode === 400,
    );
    assert.equal(
      await db.auditLog.count({
        where: {
          entityType: "PitchResource",
          entityId: resource.id,
          action: "PITCH_RESOURCE_PRICING_UPDATED",
        },
      }),
      1,
    );
  } finally {
    await db.pitchRateRule.deleteMany({ where: { resourceId: resource.id } });
    await db.pitchResourceSchedule.deleteMany({ where: { resourceId: unpriced.id } });
    await db.pitchResource.deleteMany({
      where: { id: { in: [resource.id, ...additionalResources.map((item) => item.id)] } },
    });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id, outsider.id] } } });
  }
});
