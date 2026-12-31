import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PlaceService } from "../apps/api/src/modules/places/application/place.service.js";
import { PrismaPlaceRepository } from "../apps/api/src/modules/places/infrastructure/prisma-place.repository.js";

const db = getDatabaseClient();

test("a Pitch venue map-location save persists and reloads without disturbing Place identity or Pitch setup", async () => {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const admin = await db.user.create({ data: {} });
  const owner = await db.user.create({ data: {} });
  const address = `7 Shared Street ${suffix}`;
  const base = {
    address,
    city: "Tunis",
    countryCode: "TN",
    timezone: "Africa/Tunis",
    phone: "+21620000000",
    description: "Original description",
    moderationStatus: "APPROVED" as const,
    suggestedByUserId: owner.id,
  };
  const place = await db.place.create({
    data: {
      ...base,
      slug: `venue-map-${suffix}`,
      name: `Venue Map ${suffix}`,
      ownerships: { create: { userId: owner.id, verifiedByUserId: admin.id } },
      capabilities: {
        create: {
          kind: "PITCH",
          status: "APPROVED",
          summary: "Pitch fixture",
          hourlyRateMinor: 6000,
          currency: "TND",
          reviewedByUserId: admin.id,
          pitchResources: {
            create: {
              name: "Field A",
              format: "FIVE_V_FIVE",
              surfaceType: "ARTIFICIAL_TURF",
              environment: "OUTDOOR",
              baseRateMinor: 40_000,
              currency: "TND",
            },
          },
        },
      },
      images: { create: { imageUrl: "https://media.example.test/venue.webp", sortOrder: 0 } },
    },
    include: { capabilities: { include: { pitchResources: true } }, images: true },
  });
  // A second, differently named Place at the very same address is a valid separate venue.
  const sibling = await db.place.create({
    data: {
      ...base,
      phone: "+21621111111",
      slug: `venue-map-sibling-${suffix}`,
      name: `Sibling Venue ${suffix}`,
    },
  });
  const service = new PlaceService(
    new PrismaPlaceRepository(db, new PrismaAuditWriter(db)),
    {
      isPlatformAdmin: async (userId) => userId === admin.id,
      async requirePlatformAdmin() {},
      can: async () => false,
      async requireCapability() {},
    },
    { resolve: async (value) => value },
  );

  try {
    const location = {
      address: `12 Confirmed Avenue ${suffix}`,
      city: "La Marsa",
      countryCode: "TN" as const,
      houma: "Gammarth",
      latitude: 36.8065432,
      longitude: 10.1815432,
    };
    await service.updatePitchListing(owner.id, place.id, location);

    const reloaded = await service.getPublic(place.id);
    assert.deepEqual(
      {
        address: reloaded.address,
        city: reloaded.city,
        countryCode: reloaded.countryCode,
        houma: reloaded.houma,
        latitude: reloaded.latitude,
        longitude: reloaded.longitude,
      },
      location,
    );
    // Identity, booking setup and media are untouched by a location-only save.
    assert.equal(reloaded.name, place.name);
    assert.equal(reloaded.slug, place.slug);
    assert.equal(reloaded.phone, base.phone);
    assert.equal(reloaded.description, base.description);
    assert.equal(reloaded.countryCode, "TN");
    assert.equal(reloaded.timezone, "Africa/Tunis");
    assert.equal(reloaded.images.length, 1);
    const capability = await db.placeCapability.findUniqueOrThrow({
      where: { id: place.capabilities[0]!.id },
      include: { pitchResources: true },
    });
    assert.equal(capability.hourlyRateMinor, 6000);
    assert.equal(capability.pitchResources.length, 1);
    assert.equal(capability.pitchResources[0]!.baseRateMinor, 40_000);

    // Clearing the map point is a valid save and reads back as no coordinates.
    await service.updatePitchListing(owner.id, place.id, { latitude: null, longitude: null });
    const cleared = await service.getPublic(place.id);
    assert.equal(cleared.latitude, null);
    assert.equal(cleared.longitude, null);
    assert.equal(cleared.address, location.address);

    // The sibling venue keeps its own identity at the shared address.
    assert.equal((await service.getPublic(sibling.id)).address, address);
    assert.equal((await service.getPublic(sibling.id)).name, `Sibling Venue ${suffix}`);
  } finally {
    await db.pitchResource.deleteMany({ where: { pitchCapability: { placeId: place.id } } });
    await db.place.deleteMany({ where: { id: { in: [place.id, sibling.id] } } });
    await db.user.deleteMany({ where: { id: { in: [admin.id, owner.id] } } });
  }
});
