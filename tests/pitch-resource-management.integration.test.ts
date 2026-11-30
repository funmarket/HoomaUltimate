import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { PitchResourceError } from "../apps/api/src/modules/pitch/application/pitch-resource.error.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { PitchResourceService } from "../apps/api/src/modules/pitch/application/pitch-resource.service.js";
import { PrismaPitchResourceRepository } from "../apps/api/src/modules/pitch/infrastructure/prisma-pitch-resource.repository.js";

const db = getDatabaseClient();

test("approved Pitch owners manage multiple independently rentable resources", async () => {
  const suffix = Date.now().toString(36);
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-resources-${suffix}`,
      name: `Pitch Resources ${suffix}`,
      address: "1 Resource Road",
      moderationStatus: "APPROVED",
      suggestedByUserId: outsider.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Approved Pitch capability",
          hourlyRateMinor: 50_000,
          currency: "TND",
          reviewedByUserId: admin.id,
        },
      },
    },
    include: { capabilities: true },
  });
  const capability = place.capabilities[0]!;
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
  const placeService = new PlaceService(
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db)),
    access,
    { resolve: async (value) => value },
  );
  const repository = new PrismaPitchResourceRepository(db, new PrismaAuditWriter(db));
  const service = new PitchResourceService(repository, placeService, access);
  let resourceIds: string[] = [];

  try {
    assert.deepEqual(await service.listResources(owner.id, place.id), []);

    const first = await service.createResource(owner.id, place.id, {
      name: "North 5-a-side",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      floodlit: true,
      slotDurationMinutes: 60,
    });
    resourceIds = [first.id];
    const second = await service.createResource(owner.id, place.id, {
      name: "Indoor Court",
      format: "SEVEN_V_SEVEN",
      surfaceType: "HARD_SURFACE",
      environment: "INDOOR",
    });
    resourceIds.push(second.id);

    const persistedCapabilityIds = await db.pitchResource.findMany({
      where: { id: { in: resourceIds } },
      select: { pitchCapabilityId: true },
      orderBy: { sortOrder: "asc" },
    });
    assert.deepEqual(
      persistedCapabilityIds.map(({ pitchCapabilityId }) => pitchCapabilityId),
      [capability.id, capability.id],
    );
    assert.equal(second.slotDurationMinutes, 60);
    assert.deepEqual(
      (await service.listResources(owner.id, place.id)).map((resource) => resource.id),
      resourceIds,
    );

    const updated = await service.updateResource(owner.id, place.id, first.id, {
      name: "North Covered Field",
      environment: "COVERED",
    });
    assert.equal(updated.name, "North Covered Field");
    assert.equal(updated.environment, "COVERED");
    assert.equal(updated.format, "FIVE_V_FIVE");

    await assert.rejects(
      service.createResource(outsider.id, place.id, {
        name: "Outsider Field",
        format: "FIVE_V_FIVE",
        surfaceType: "NATURAL_GRASS",
        environment: "OUTDOOR",
      }),
      (error: unknown) => error instanceof PitchResourceError && error.statusCode === 403,
    );
    await assert.rejects(
      service.archiveResource(admin.id, place.id, first.id),
      (error: unknown) => error instanceof PitchResourceError && error.statusCode === 403,
    );

    const archived = await service.archiveResource(owner.id, place.id, first.id);
    assert.ok(archived.archivedAt);
    assert.equal((await service.listResources(owner.id, place.id)).length, 2);
    assert.deepEqual(
      (await repository.listActiveForPlace(place.id)).map((resource) => resource.id),
      [second.id],
    );
    await assert.rejects(
      service.updateResource(owner.id, place.id, first.id, { name: "Archived Field" }),
      (error: unknown) => error instanceof PitchResourceError && error.statusCode === 409,
    );

    assert.equal(
      await db.pitchResource.count({
        where: { id: { in: resourceIds }, pitchCapabilityId: capability.id },
      }),
      2,
    );
    assert.equal(
      await db.auditLog.count({
        where: {
          entityType: "PitchResource",
          entityId: { in: resourceIds },
          action: {
            in: ["PITCH_RESOURCE_CREATED", "PITCH_RESOURCE_UPDATED", "PITCH_RESOURCE_ARCHIVED"],
          },
        },
      }),
      4,
    );
  } finally {
    await db.pitchResource.deleteMany({ where: { id: { in: resourceIds } } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id, outsider.id] } } });
  }
});

test("a historical approved Pitch has no fabricated resources and unsupported capability is denied", async () => {
  const suffix = `${Date.now().toString(36)}-legacy`;
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-resource-legacy-${suffix}`,
      name: `Legacy Pitch ${suffix}`,
      address: "2 Resource Road",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Historical one-rate Pitch",
          hourlyRateMinor: 70_000,
          currency: "TND",
          reviewedByUserId: admin.id,
        },
      },
    },
  });
  const access: PlatformAdminAccessPort = {
    async isPlatformAdmin() {
      return false;
    },
    async requirePlatformAdmin() {},
    async can() {
      return false;
    },
    async requireCapability() {},
  };
  const placeService = new PlaceService(
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db)),
    access,
    { resolve: async (value) => value },
  );
  const service = new PitchResourceService(
    new PrismaPitchResourceRepository(db, new PrismaAuditWriter(db)),
    placeService,
    access,
  );

  try {
    assert.deepEqual(await service.listResources(owner.id, place.id), []);
    await db.placeCapability.updateMany({
      where: { placeId: place.id, kind: "PITCH" },
      data: { status: "REJECTED" },
    });
    await assert.rejects(
      service.createResource(owner.id, place.id, {
        name: "Unavailable Field",
        format: "FIVE_V_FIVE",
        surfaceType: "ARTIFICIAL_TURF",
        environment: "OUTDOOR",
      }),
      (error: unknown) => error instanceof PitchResourceError && error.statusCode === 409,
    );
    assert.equal(
      await db.pitchResource.count({ where: { pitchCapability: { placeId: place.id } } }),
      0,
    );
  } finally {
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id] } } });
  }
});
