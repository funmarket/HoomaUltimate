import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { AppError } from "../apps/api/src/http/errors/app-error.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";

const db = getDatabaseClient();

test("Place venue country and timezone stay null until a verified owner supplies both", async () => {
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `venue-location-${Date.now().toString(36)}`,
      name: "Venue Location Test",
      address: "1 Venue Road",
      moderationStatus: "APPROVED",
      suggestedByUserId: outsider.id,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
    },
  });
  const platformAdmin: PlatformAdminAccessPort = {
    async isPlatformAdmin(userId) {
      return userId === admin.id;
    },
    async requirePlatformAdmin() {},
    async can() {
      return true;
    },
    async requireCapability() {},
  };
  const service = new PlaceService(
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db)),
    platformAdmin,
    { resolve: async (value) => value },
  );

  try {
    const point = {
      address: "2 Confirmed Venue Road",
      latitude: 36.8001234,
      longitude: 10.1801234,
    };
    await service.update(owner.id, place.id, point);
    const reopened = await service.getPublic(place.id);
    assert.deepEqual(
      { address: reopened.address, latitude: reopened.latitude, longitude: reopened.longitude },
      point,
    );
    await assert.rejects(
      service.update(outsider.id, place.id, { ...point, address: "Unauthorized edit" }),
      (error: unknown) => error instanceof AppError && error.statusCode === 403,
    );
    assert.equal((await service.getPublic(place.id)).address, point.address);

    const historical = await service.getPublic(place.id);
    assert.equal(historical.countryCode, null);
    assert.equal(historical.timezone, null);

    const updated = await service.updateVenueLocation(owner.id, place.id, {
      countryCode: "TN",
      timezone: "Africa/Tunis",
    });
    assert.deepEqual(updated, { countryCode: "TN", timezone: "Africa/Tunis" });
    assert.deepEqual(
      await db.place.findUnique({
        where: { id: place.id },
        select: { countryCode: true, timezone: true },
      }),
      { countryCode: "TN", timezone: "Africa/Tunis" },
    );

    await assert.rejects(
      service.updateVenueLocation(outsider.id, place.id, {
        countryCode: "TN",
        timezone: "Africa/Tunis",
      }),
      (error: unknown) => error instanceof AppError && error.statusCode === 403,
    );
    await assert.rejects(
      service.updateVenueLocation(admin.id, place.id, {
        countryCode: "TN",
        timezone: "Africa/Tunis",
      }),
      (error: unknown) => error instanceof AppError && error.statusCode === 403,
    );
    assert.equal(
      await db.auditLog.count({
        where: { action: "PLACE_VENUE_LOCATION_UPDATED", entityType: "Place", entityId: place.id },
      }),
      1,
    );
  } finally {
    await db.place.delete({ where: { id: place.id } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id, outsider.id] } } });
  }
});
