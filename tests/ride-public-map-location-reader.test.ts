import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { PrismaRideReferenceReader } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-reference.readers.js";

test("Ride map projection reads the public offer's confirmed custom destination", async () => {
  const reader = new PrismaRideReferenceReader({
    rideOffer: {
      findFirst: async () => ({
        customDestinationLabel: "Updated Tunis",
        customDestinationLatitude: 36.8,
        customDestinationLongitude: 10.2,
      }),
    },
  } as unknown as PrismaClient);
  assert.deepEqual(
    await reader.resolvePublicRideDestinationMapLocation(
      { type: "CUSTOM", label: "Tunis" },
      "offer-1",
    ),
    { label: "Updated Tunis", latitude: 36.8, longitude: 10.2 },
  );
});

test("Ride map projection reads coordinates only from an approved, public Place", async () => {
  let placeQuery: unknown;
  const reader = new PrismaRideReferenceReader({
    place: {
      findFirst: async (query: unknown) => {
        placeQuery = query;
        return { latitude: 36.8, longitude: 10.18 };
      },
    },
  } as unknown as PrismaClient);

  const location = await reader.resolvePublicRideDestinationMapLocation({
    type: "PLACE",
    placeId: "place-1",
    name: "Public cafe",
    city: "Tunis",
    houma: null,
  });

  assert.deepEqual(location, { label: "Public cafe", latitude: 36.8, longitude: 10.18 });
  assert.deepEqual(placeQuery, {
    where: { id: "place-1", moderationStatus: "APPROVED", archivedAt: null },
    select: { latitude: true, longitude: true },
  });
});

test("Ride map projection omits absent, invalid and custom destination coordinates", async () => {
  const reader = new PrismaRideReferenceReader({
    place: { findFirst: async () => ({ latitude: null, longitude: 10.18 }) },
    event: {
      findFirst: async () => ({
        status: "PUBLISHED",
        place: {
          latitude: 95,
          longitude: 10.18,
          moderationStatus: "APPROVED",
          archivedAt: null,
        },
      }),
    },
  } as unknown as PrismaClient);

  assert.equal(
    await reader.resolvePublicRideDestinationMapLocation({
      type: "PLACE",
      placeId: "place-1",
      name: "Public cafe",
      city: "Tunis",
      houma: null,
    }),
    null,
  );
  assert.equal(
    await reader.resolvePublicRideDestinationMapLocation({
      type: "EVENT",
      eventId: "event-1",
      title: "Watch event",
      startsAt: new Date().toISOString(),
    }),
    null,
  );
  assert.equal(
    await reader.resolvePublicRideDestinationMapLocation({ type: "CUSTOM", label: "A stadium" }),
    null,
  );
});

test("Ride map projection does not expose a cancelled Event venue", async () => {
  const reader = new PrismaRideReferenceReader({
    event: {
      findFirst: async (query: unknown) => {
        assert.deepEqual(query, {
          where: { id: "event-1", status: { in: ["PUBLISHED", "COMPLETED"] } },
          select: {
            status: true,
            place: {
              select: {
                latitude: true,
                longitude: true,
                moderationStatus: true,
                archivedAt: true,
              },
            },
          },
        });
        return null;
      },
    },
  } as unknown as PrismaClient);

  assert.equal(
    await reader.resolvePublicRideDestinationMapLocation({
      type: "EVENT",
      eventId: "event-1",
      title: "Cancelled event",
      startsAt: new Date().toISOString(),
    }),
    null,
  );
});
