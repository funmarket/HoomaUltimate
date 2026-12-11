import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import type { PlatformAdminAccessPort } from "../apps/api/src/application/platform-admin-access.port.js";
import { AppError } from "../apps/api/src/http/errors/app-error.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";
import { pitchPlaceReservationGuard } from "../apps/api/src/modules/pitch/infrastructure/pitch-place-reservation-guard.persistence.js";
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
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db), pitchPlaceReservationGuard),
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

test("automatic venue initialization is atomic and never overwrites a country or time zone", async () => {
  const owner = await db.user.create({ data: {} });
  const admin = await db.user.create({ data: {} });
  const mk = (name: string) =>
    db.place.create({
      data: {
        slug: `venue-init-${name}-${Date.now().toString(36)}`,
        name: `Venue Init ${name}`,
        address: `1 Init Road ${name}`,
        moderationStatus: "APPROVED",
        suggestedByUserId: owner.id,
        ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      },
    });
  const [bare, onlyZone, onlyCountry] = [await mk("bare"), await mk("zone"), await mk("country")];
  await db.place.update({ where: { id: onlyZone.id }, data: { timezone: "Europe/Paris" } });
  await db.place.update({ where: { id: onlyCountry.id }, data: { countryCode: "FR" } });
  const platformAdmin: PlatformAdminAccessPort = {
    async isPlatformAdmin() {
      return false;
    },
    async requirePlatformAdmin() {},
    async can() {
      return true;
    },
    async requireCapability() {},
  };
  const service = new PlaceService(
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db), pitchPlaceReservationGuard),
    platformAdmin,
    { resolve: async (value) => value },
  );
  const read = (id: string) =>
    db.place.findUniqueOrThrow({ where: { id }, select: { countryCode: true, timezone: true } });

  try {
    // Two sessions initialize the same unset venue at once with different zones: exactly one wins
    // and both are told the authoritative stored value.
    const results = await Promise.all([
      service.updateVenueLocation(owner.id, bare.id, {
        countryCode: "TN",
        timezone: "Africa/Tunis",
        onlyIfUnset: true,
      }),
      service.updateVenueLocation(owner.id, bare.id, {
        countryCode: "FR",
        timezone: "Europe/Paris",
        onlyIfUnset: true,
      }),
    ]);
    const stored = await read(bare.id);
    assert.deepEqual(results[0], stored);
    assert.deepEqual(results[1], stored);
    assert.equal(
      await db.auditLog.count({
        where: { action: "PLACE_VENUE_LOCATION_UPDATED", entityType: "Place", entityId: bare.id },
      }),
      1,
      "only the winning initialization is audited",
    );

    // Partly configured venues keep exactly what they have.
    assert.deepEqual(
      await service.updateVenueLocation(owner.id, onlyZone.id, {
        countryCode: "TN",
        timezone: "Africa/Tunis",
        onlyIfUnset: true,
      }),
      { countryCode: null, timezone: "Europe/Paris" },
    );
    assert.deepEqual(await read(onlyZone.id), { countryCode: null, timezone: "Europe/Paris" });
    assert.deepEqual(
      await service.updateVenueLocation(owner.id, onlyCountry.id, {
        countryCode: "TN",
        timezone: "Africa/Tunis",
        onlyIfUnset: true,
      }),
      { countryCode: "FR", timezone: null },
    );
    assert.deepEqual(await read(onlyCountry.id), { countryCode: "FR", timezone: null });

    // An explicit correction (no flag) still replaces the stored values.
    await service.updateVenueLocation(owner.id, onlyZone.id, {
      countryCode: "TN",
      timezone: "Africa/Tunis",
    });
    assert.deepEqual(await read(onlyZone.id), { countryCode: "TN", timezone: "Africa/Tunis" });

    // The flag cannot clear a venue.
    await assert.rejects(
      service.updateVenueLocation(owner.id, bare.id, {
        countryCode: null,
        timezone: null,
        onlyIfUnset: true,
      }),
    );
  } finally {
    await db.place.deleteMany({ where: { id: { in: [bare.id, onlyZone.id, onlyCountry.id] } } });
    await db.user.deleteMany({ where: { id: { in: [owner.id, admin.id] } } });
  }
});
