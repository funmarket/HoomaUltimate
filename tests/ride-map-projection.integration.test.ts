import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { PrismaRideOfferRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride.repository.js";
import { PrismaRideReferenceReader } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-reference.readers.js";

test("Ride map snapshot preserves canonical Place/Event geography and clears custom points on switching", async () => {
  const db = getDatabaseClient();
  const user = await db.user.create({ data: {} });
  const place = await db.place.create({
    data: {
      slug: `ride-map-${user.id}`,
      name: "Canonical venue",
      address: "Public venue address",
      suggestedByUserId: user.id,
      moderationStatus: "APPROVED",
      latitude: 36.8,
      longitude: 10.2,
    },
  });
  const event = await db.event.create({
    data: {
      createdByUserId: user.id,
      type: "WATCH",
      title: "Canonical event",
      startsAt: new Date(Date.now() + 3600000),
      placeId: place.id,
    },
  });
  const offers = new PrismaRideOfferRepository(db);
  const reader = new PrismaRideReferenceReader(db);
  const offer = await offers.create(user.id, {
    destination: { type: "CUSTOM", customDestinationLabel: "Custom", latitude: 0, longitude: 0 },
    originAreaLabel: "Public area",
    departureAt: new Date(Date.now() + 3600000).toISOString(),
    totalSeats: 1,
  });
  try {
    assert.deepEqual((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, {
      label: "Custom",
      latitude: 0,
      longitude: 0,
    });
    await offers.update(offer.id, user.id, { destination: { type: "PLACE", placeId: place.id } });
    assert.deepEqual((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, {
      label: "Canonical venue",
      latitude: 36.8,
      longitude: 10.2,
    });
    let row = await db.rideOffer.findUniqueOrThrow({ where: { id: offer.id } });
    assert.equal(row.customDestinationLatitude, null);
    assert.equal(row.customDestinationLongitude, null);
    await offers.update(offer.id, user.id, {
      destination: { type: "CUSTOM", customDestinationLabel: "Other", latitude: 1, longitude: 2 },
    });
    await offers.update(offer.id, user.id, { destination: { type: "EVENT", eventId: event.id } });
    assert.deepEqual((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, {
      label: "Canonical event",
      latitude: 36.8,
      longitude: 10.2,
    });
    row = await db.rideOffer.findUniqueOrThrow({ where: { id: offer.id } });
    assert.equal(row.customDestinationLatitude, null);
    await db.event.update({ where: { id: event.id }, data: { status: "CANCELLED" } });
    assert.equal((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, null);
    await offers.update(offer.id, user.id, { destination: { type: "PLACE", placeId: place.id } });
    await db.place.update({ where: { id: place.id }, data: { archivedAt: new Date() } });
    assert.equal((await reader.resolvePublicRideDestinationMapLocation(offer.id))?.location, null);
  } finally {
    await db.rideOffer.delete({ where: { id: offer.id } });
    await db.event.delete({ where: { id: event.id } });
    await db.place.delete({ where: { id: place.id } });
    await db.user.delete({ where: { id: user.id } });
  }
});
