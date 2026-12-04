import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { errorHandler } from "../apps/api/src/http/errors/error-handler.js";
import type { AuthenticatedRequest } from "../apps/api/src/modules/identity/http/auth-request.js";
import { registerPitchResourcesRoutes } from "../apps/api/src/modules/pitch/http/pitch-member-resources.routes.js";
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

test("resource HTTP writes enforce new durations under the lock without rewriting legacy bookings", async () => {
  const owner = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `pitch-duration-${crypto.randomUUID()}`,
      name: "Resource duration test",
      address: "1 Resource Road",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: owner.id } },
      capabilities: {
        create: { kind: "PITCH", status: "APPROVED", hourlyRateMinor: 0, currency: "TND" },
      },
    },
    include: { capabilities: true },
  });
  const capability = place.capabilities[0]!;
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
  const audit = new PrismaAuditWriter(db);
  const resources = new PitchResourceService(
    new PrismaPitchResourceRepository(db, audit),
    new PlaceService(new PrismaPlaceRepository(db, audit), access, {
      resolve: async (value) => value,
    }),
    access,
  );
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthenticatedRequest).auth = {
      userId: request.header("x-test-role") === "outsider" ? outsider.id : owner.id,
    } as never;
    next();
  });
  const router = express.Router();
  registerPitchResourcesRoutes(router, { resources });
  app.use(router);
  app.use(errorHandler);
  const server = app.listen(0, "127.0.0.1");
  const defaults = {
    name: "Legacy court",
    format: "FIVE_V_FIVE",
    surfaceType: "ARTIFICIAL_TURF",
    environment: "OUTDOOR",
  } as const;

  try {
    await new Promise<void>((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const base = `http://127.0.0.1:${address.port}/${place.id}/resources`;
    const legacy = await db.pitchResource.create({
      data: { ...defaults, pitchCapabilityId: capability.id, slotDurationMinutes: 75 },
    });
    const booking = await db.pitchBooking.create({
      data: {
        resourceId: legacy.id,
        bookedByUserId: outsider.id,
        startsAt: new Date("2030-03-04T08:00:00.000Z"),
        endsAt: new Date("2030-03-04T09:15:00.000Z"),
        durationMinutes: 75,
        quotedPriceMinor: 0,
        quotedCurrency: "TND",
        idempotencyKey: crypto.randomUUID(),
      },
    });
    await db.pitchResourceSchedule.create({
      data: { resourceId: legacy.id, weekday: "MONDAY", startMinute: 540, endMinute: 1080 },
    });

    const patch = (data: object, role = "owner") =>
      fetch(`${base}/${legacy.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json", "x-test-role": role },
        body: JSON.stringify(data),
      });
    const create = (slotDurationMinutes: number) =>
      fetch(base, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...defaults, slotDurationMinutes }),
      });

    const initialRead = await fetch(base);
    assert.equal(initialRead.status, 200);
    assert.equal((await initialRead.json())[0].slotDurationMinutes, 75);
    const inherited = await patch({ name: "Legacy renamed", slotDurationMinutes: 75 });
    assert.equal(inherited.status, 200);
    assert.equal((await inherited.json()).slotDurationMinutes, 75);
    const metadataOnly = await patch({ floodlit: true });
    assert.equal(metadataOnly.status, 200);
    assert.equal((await metadataOnly.json()).slotDurationMinutes, 75);

    assert.equal((await patch({ slotDurationMinutes: 90 }, "outsider")).status, 403);
    for (const minutes of [30, 59, 61, 1441]) {
      assert.equal((await patch({ slotDurationMinutes: minutes })).status, 400);
    }
    for (const minutes of [30, 59, 75, 1441]) {
      assert.equal((await create(minutes)).status, 400);
    }
    const active = await patch({ slotDurationMinutes: 90 });
    assert.equal(active.status, 409);
    assert.equal((await active.json()).error.code, "PITCH_ACTIVE_BOOKING_CONFLICT");

    await db.pitchBooking.update({ where: { id: booking.id }, data: { status: "COMPLETED" } });
    for (const minutes of [60, 90, 120, 150, 180, 1440]) {
      const written = await patch({ slotDurationMinutes: minutes });
      assert.equal(written.status, 200, `${minutes} minutes must be accepted`);
      assert.equal((await written.json()).slotDurationMinutes, minutes);
    }
    assert.equal(
      (await patch({ slotDurationMinutes: 75 })).status,
      400,
      "cannot restore a legacy size",
    );
    assert.equal((await create(1440)).status, 201);
    const historical = await db.pitchBooking.findUniqueOrThrow({ where: { id: booking.id } });
    assert.equal(historical.durationMinutes, booking.durationMinutes);
    assert.deepEqual(historical.startsAt, booking.startsAt);
    assert.deepEqual(historical.endsAt, booking.endsAt);
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    const resource = { pitchCapabilityId: capability.id };
    await db.pitchBooking.deleteMany({ where: { resource } });
    await db.pitchResourceSchedule.deleteMany({ where: { resource } });
    await db.pitchResource.deleteMany({ where: resource });
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, outsider.id] } } });
  }
});
