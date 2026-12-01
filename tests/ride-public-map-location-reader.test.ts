import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { PrismaRideReferenceReader } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-reference.readers.js";

const place = {
  name: "Canonical cafe",
  latitude: 36.8,
  longitude: 10.2,
  moderationStatus: "APPROVED",
  archivedAt: null,
};
const base = {
  customDestinationLabel: null,
  customDestinationLatitude: null,
  customDestinationLongitude: null,
  destinationPlace: null,
  destinationEvent: null,
};
function reader(row: unknown) {
  let reads = 0;
  return {
    instance: new PrismaRideReferenceReader({
      $transaction: async (callback: (tx: unknown) => Promise<unknown>, options: unknown) => {
        assert.deepEqual(options, { isolationLevel: "RepeatableRead" });
        return callback({
          rideOffer: {
            findFirst: async (query: { where: unknown }) => {
              reads++;
              const where = query.where as {
                id: string;
                OR: Array<{ status: unknown; departureAt?: { gt: Date } }>;
              };
              assert.equal(where.id, "offer-1");
              assert.deepEqual(
                where.OR.map((condition) => condition.status),
                [{ in: ["OPEN", "FULL"] }, "DEPARTED"],
              );
              assert.ok(where.OR[0]?.departureAt?.gt instanceof Date);
              return row;
            },
          },
        });
      },
    } as unknown as PrismaClient),
    reads: () => reads,
  };
}

test("public map projects label and coordinates from one Ride snapshot", async () => {
  const fixture = reader({
    ...base,
    customDestinationLabel: "Carthage",
    customDestinationLatitude: 0,
    customDestinationLongitude: 0,
  });
  assert.deepEqual(await fixture.instance.resolvePublicRideDestinationMapLocation("offer-1"), {
    label: "Carthage",
    latitude: 0,
    longitude: 0,
  });
  assert.equal(fixture.reads(), 1);
});

test("public map rejects missing and invalid custom pairs", async () => {
  for (const values of [
    [null, 10],
    [36, null],
    [91, 10],
    [36, 181],
    [NaN, 10],
  ]) {
    const fixture = reader({
      ...base,
      customDestinationLabel: "Custom",
      customDestinationLatitude: values[0],
      customDestinationLongitude: values[1],
    });
    assert.equal(await fixture.instance.resolvePublicRideDestinationMapLocation("offer-1"), null);
  }
  assert.equal(
    await reader(null).instance.resolvePublicRideDestinationMapLocation("offer-1"),
    null,
  );
});

test("public map uses canonical approved Place and allowed Event geography", async () => {
  assert.deepEqual(
    await reader({
      ...base,
      destinationPlace: place,
    }).instance.resolvePublicRideDestinationMapLocation("offer-1"),
    { label: "Canonical cafe", latitude: 36.8, longitude: 10.2 },
  );
  for (const status of ["PUBLISHED", "COMPLETED"]) {
    assert.deepEqual(
      await reader({
        ...base,
        destinationEvent: { title: "Event", status, place },
      }).instance.resolvePublicRideDestinationMapLocation("offer-1"),
      { label: "Event", latitude: 36.8, longitude: 10.2 },
    );
  }
});

test("public map excludes archived/unapproved Places and cancelled Events", async () => {
  for (const invalid of [
    { ...place, archivedAt: new Date() },
    { ...place, moderationStatus: "PENDING" },
    null,
  ]) {
    assert.equal(
      await reader({
        ...base,
        destinationPlace: invalid,
      }).instance.resolvePublicRideDestinationMapLocation("offer-1"),
      null,
    );
    assert.equal(
      await reader({
        ...base,
        destinationEvent: { title: "Event", status: "PUBLISHED", place: invalid },
      }).instance.resolvePublicRideDestinationMapLocation("offer-1"),
      null,
    );
  }
  assert.equal(
    await reader({
      ...base,
      destinationEvent: { title: "Event", status: "CANCELLED", place },
    }).instance.resolvePublicRideDestinationMapLocation("offer-1"),
    null,
  );
});
