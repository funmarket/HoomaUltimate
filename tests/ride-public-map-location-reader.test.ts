import assert from "node:assert/strict";
import test from "node:test";
import type { PrismaClient } from "@hooma/database";
import { PrismaRideReferenceReader } from "../apps/api/src/modules/rides/shared/infrastructure/prisma-ride-reference.readers.js";

const place = {
  name: "Canonical cafe",
  latitude: 36.8,
  longitude: 10.2,
  moderationStatus: "APPROVED",
  archivedAt: null,
};
const base = {
  originAreaLabel: "Public area",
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
                status: unknown;
                departureAt?: { gt: Date };
              };
              assert.equal(where.id, "offer-1");
              assert.deepEqual(where.status, { in: ["OPEN", "FULL"] });
              assert.ok(where.departureAt?.gt instanceof Date);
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
  assert.deepEqual(
    (await fixture.instance.resolvePublicRideDestinationMapLocation("offer-1"))?.location,
    {
      label: "Carthage",
      latitude: 0,
      longitude: 0,
    },
  );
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
    assert.equal(
      (await fixture.instance.resolvePublicRideDestinationMapLocation("offer-1"))?.location,
      null,
    );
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
    {
      destinationLabel: "Canonical cafe",
      originAreaLabel: "Public area",
      searchText: "Canonical cafe",
      location: { label: "Canonical cafe", latitude: 36.8, longitude: 10.2 },
    },
  );
  for (const status of ["PUBLISHED", "COMPLETED"]) {
    assert.deepEqual(
      (
        await reader({
          ...base,
          destinationEvent: { title: "Event", status, place },
        }).instance.resolvePublicRideDestinationMapLocation("offer-1")
      )?.location,
      { label: "Event", latitude: 36.8, longitude: 10.2 },
    );
  }
});

test("public map retains eligible Offers while withholding archived Places and ineligible Event geography", async () => {
  for (const invalid of [
    { ...place, archivedAt: new Date() },
    { ...place, moderationStatus: "PENDING" },
    null,
  ]) {
    assert.equal(
      (
        await reader({
          ...base,
          destinationPlace: invalid,
        }).instance.resolvePublicRideDestinationMapLocation("offer-1")
      )?.location,
      null,
    );
    assert.equal(
      (
        await reader({
          ...base,
          destinationEvent: { title: "Event", status: "PUBLISHED", place: invalid },
        }).instance.resolvePublicRideDestinationMapLocation("offer-1")
      )?.location,
      null,
    );
  }
  const ineligibleEvent = await reader({
    ...base,
    destinationEvent: { title: "Event", status: "CANCELLED", place },
  }).instance.resolvePublicRideDestinationMapLocation("offer-1");
  assert.equal(ineligibleEvent?.location, null);
  assert.equal(ineligibleEvent?.destinationLabel, null);
  assert.equal(ineligibleEvent?.searchText, null);
});

test("public map never projects a private Play event venue, but keeps an open one", async () => {
  const venue = { ...place, city: "Tunis", houma: "Lac" };
  const read = (visibility: string | null) =>
    reader({
      ...base,
      destinationEvent: {
        title: "Game",
        status: "PUBLISHED",
        playDetails: visibility ? { visibility } : null,
        place: venue,
      },
    }).instance.resolvePublicRideDestinationMapLocation("offer-1");

  assert.deepEqual(await read("PRIVATE"), {
    destinationLabel: "Game",
    originAreaLabel: "Public area",
    searchText: "Game",
    location: null,
  });
  for (const visibility of ["OPEN", null]) {
    assert.deepEqual(await read(visibility), {
      destinationLabel: "Game",
      originAreaLabel: "Public area",
      searchText: "Game Tunis Lac",
      location: { label: "Game", latitude: 36.8, longitude: 10.2 },
    });
  }
});
