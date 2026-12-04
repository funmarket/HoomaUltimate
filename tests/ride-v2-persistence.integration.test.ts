import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { getDatabaseClient, Prisma } from "@hooma/database";
import { PrismaFootballVenueReader } from "../apps/api/src/modules/places/infrastructure/prisma-football-venue.reader.js";
import {
  PrismaRideOfferRepository,
  PrismaRideRequestRepository,
} from "../apps/api/src/modules/rides/infrastructure/prisma-ride.repository.js";
import type { RideV2EligibilityFacts } from "../apps/api/src/modules/rides/domain/ride-product-policy.js";

const db = getDatabaseClient();
const offers = new PrismaRideOfferRepository(db);
const requests = new PrismaRideRequestRepository(db);
const future = (minutes: number) => new Date(Date.now() + minutes * 60_000);
const origin = { label: "private location", latitude: 0, longitude: 12 };
const offerCore = {
  originAreaLabel: "Fixture area",
  originLocation: origin,
  departureAt: future(90).toISOString(),
  totalSeats: 2,
};
const requestCore = {
  pickupAreaLabel: "Fixture area",
  pickupLocation: origin,
  desiredDepartureAt: future(90).toISOString(),
  expiresAt: future(60).toISOString(),
  passengerCount: 1,
};
const custom = { type: "CUSTOM", customDestinationLabel: "Fixture stop" } as const;
const coordinateDestination = { ...custom, latitude: 0, longitude: -8 } as const;
const free = { type: "FREE" } as const;
function cash(currency: string) {
  return { type: "CASH", currency, amountMinor: 1550 };
}
const split = { type: "SPLIT_GAS", amountMinor: 500, currency: "TND", basis: "PER_SEAT" } as const;

async function createFixture() {
  const owner = await db.user.create({ data: {} });
  const outsider = await db.user.create({ data: {} });
  const venue = await db.place.create({
    data: {
      slug: randomUUID(),
      name: "R05 fixture pitch",
      address: "Fixture address",
      latitude: 0,
      longitude: -8,
      moderationStatus: "APPROVED",
      suggestedByUserId: owner.id,
      capabilities: {
        create: [{ kind: "PITCH", status: "APPROVED", hourlyRateMinor: 150, currency: "TND" }],
      },
    },
  });
  const match = await db.event.create({
    data: {
      createdByUserId: owner.id,
      type: "PLAY",
      placeId: venue.id,
      title: "R05 fixture match",
      startsAt: future(95),
    },
  });
  const facts: RideV2EligibilityFacts = {
    place: {
      placeId: venue.id,
      moderationStatus: "APPROVED",
      archived: false,
      latitude: 0,
      longitude: -8,
    },
    footballVenue: await new PrismaFootballVenueReader(db).getEligible(venue.id),
    match: { eventId: match.id, placeId: venue.id, status: "PUBLISHED", viewerCanAccess: true },
  };
  const dispose = () =>
    db.$transaction([
      db.rideOffer.deleteMany({ where: { driverUserId: { in: [owner.id, outsider.id] } } }),
      db.rideRequest.deleteMany({ where: { requesterUserId: { in: [owner.id, outsider.id] } } }),
      db.event.delete({ where: { id: match.id } }),
      db.place.delete({ where: { id: venue.id } }),
      db.user.deleteMany({ where: { id: { in: [owner.id, outsider.id] } } }),
    ]);
  return { owner, outsider, venue, match, facts, dispose };
}

test("R05 round-trips all authorized product/actor entries, trust boundaries, and advertised money", async (t) => {
  const f = await createFixture();
  t.after(f.dispose);
  const place = { type: "PLACE", placeId: f.venue.id };
  const cases = [
    {
      actor: "OFFER",
      productId: "MATCHDAY_RIDE",
      destination: place,
      matchEventId: f.match.id,
      compensationTerms: free,
    },
    {
      actor: "REQUEST",
      productId: "MATCHDAY_RIDE",
      destination: place,
      matchEventId: f.match.id,
      compensationTerms: cash("TND"),
    },
    {
      actor: "OFFER",
      productId: "HOOMA_RIDE",
      destination: place,
      compensationTerms: { ...cash("EUR"), basis: "PER_SEAT" },
    },
    { actor: "REQUEST", productId: "HOOMA_RIDE", destination: place, compensationTerms: free },
    {
      actor: "OFFER",
      productId: "ON_MY_WAY",
      destination: coordinateDestination,
      compensationTerms: { ...cash("USD"), basis: "TOTAL" },
    },
    { actor: "OFFER", productId: "SPLIT_GAS", destination: custom, compensationTerms: split },
    {
      actor: "REQUEST",
      productId: "REQUEST_RIDE",
      destination: custom,
      compensationTerms: cash("EUR"),
    },
  ] as const;

  for (const trip of cases) {
    await t.test(`${trip.productId} ${trip.actor}`, async () => {
      const id = f.owner.id;
      const isOffer = trip.actor === "OFFER";
      const created = isOffer
        ? await offers.createV2(id, offerCore, trip, f.facts)
        : await requests.createV2(id, requestCore, trip, f.facts);
      assert.equal(created.kind, "V2");
      if (created.kind !== "V2") throw new Error("Expected V2 product");
      const repo = isOffer ? offers : requests;
      const saved = await repo.getProductStateForOwner(created.id, id);
      assert.deepEqual(saved, created);
      assert.deepEqual(created.trip.compensationTerms, trip.compensationTerms);
      assert.equal(created.trip.productId, trip.productId);
      assert.equal(created.trip.matchEventId, "matchEventId" in trip ? trip.matchEventId : null);
      assert.equal(await repo.getProductStateForOwner(created.id, f.outsider.id), null);
      assert.equal(await repo.getPublic(created.id), null);
      assert.equal("originLocation" in created || "pickupLocation" in created, false);

      const row = isOffer
        ? await db.rideOffer.findUniqueOrThrow({ where: { id: created.id } })
        : await db.rideRequest.findUniqueOrThrow({ where: { id: created.id } });
      assert.equal(row.context, null);
      assert.equal(row.eventId, null);
      assert.equal(row.destinationPlaceId, trip.destination.type === "PLACE" ? f.venue.id : null);
      if (trip.destination === coordinateDestination)
        assert.deepEqual(created.trip.destination, coordinateDestination);
      if (trip.productId === "SPLIT_GAS") assert.equal(row.customDestinationLatitude, null);
    });
  }
  await assert.rejects(
    offers.createV2(f.owner.id, offerCore, { ...cases[0], actor: "REQUEST" }, f.facts),
    { code: "RIDE_PRODUCT_ACTOR_INCOMPATIBLE" },
  );
  await assert.rejects(
    offers.createV2(f.owner.id, offerCore, { ...cases[0], productId: "RIDE_SERVICE" }, f.facts),
    { code: "RIDE_PRODUCT_UNAVAILABLE" },
  );
  await assert.rejects(
    requests.createV2(f.owner.id, requestCore, { actor: "REQUEST", productId: "PICK_ME_UP" }, {}),
    { code: "RIDE_PRODUCT_UNAVAILABLE" },
  );
  assert.deepEqual((await offers.listForDriver(f.owner.id, { limit: 20 })).items, []);
  assert.deepEqual((await requests.listForRequester(f.owner.id, { limit: 20 })).items, []);
});

test("R08 V2 creation is durable and replay-safe in PostgreSQL", async (t) => {
  const f = await createFixture();
  t.after(f.dispose);
  const offerTrip = {
    actor: "OFFER",
    productId: "ON_MY_WAY",
    destination: custom,
    compensationTerms: free,
  } as const;
  const requestTrip = {
    actor: "REQUEST",
    productId: "REQUEST_RIDE",
    destination: custom,
    compensationTerms: free,
  } as const;
  const offerOperation = { operationId: randomUUID(), payloadHash: "a".repeat(64) };
  const competingOffers = await Promise.all(
    Array.from({ length: 6 }, () =>
      offers.createV2(f.owner.id, offerCore, offerTrip, f.facts, offerOperation),
    ),
  );
  assert.equal(new Set(competingOffers.map(({ id }) => id)).size, 1);
  assert.equal(
    await db.rideOffer.count({
      where: { driverUserId: f.owner.id, creationOperationId: offerOperation.operationId },
    }),
    1,
  );
  await assert.rejects(
    offers.createV2(f.owner.id, offerCore, offerTrip, f.facts, {
      ...offerOperation,
      payloadHash: "b".repeat(64),
    }),
    { code: "RIDE_CREATION_OPERATION_REUSED" },
  );

  const outsider = await offers.createV2(
    f.outsider.id,
    offerCore,
    offerTrip,
    f.facts,
    offerOperation,
  );
  assert.notEqual(outsider.id, competingOffers[0]?.id);

  const requestOperation = { operationId: randomUUID(), payloadHash: "c".repeat(64) };
  const firstRequest = await requests.createV2(
    f.owner.id,
    requestCore,
    requestTrip,
    f.facts,
    requestOperation,
  );
  const replayedRequest = await requests.createV2(
    f.owner.id,
    requestCore,
    requestTrip,
    f.facts,
    requestOperation,
  );
  assert.equal(replayedRequest.id, firstRequest.id);
  assert.equal(
    await db.rideRequest.count({
      where: { requesterUserId: f.owner.id, creationOperationId: requestOperation.operationId },
    }),
    1,
  );
});

test("R05 PostgreSQL rejects bypasses and keeps legacy rows and lifecycle available", async (t) => {
  const f = await createFixture();
  t.after(f.dispose);
  const legacy = await offers.create(f.owner.id, {
    ...offerCore,
    context: "GENERAL",
    destination: { type: "EVENT", eventId: f.match.id },
    compensationTerms: { ...cash("EUR"), currency: "EUR", basis: "TOTAL" },
  });
  const legacyRequest = await requests.create(f.owner.id, {
    ...requestCore,
    context: "MATCHDAY",
    destination: { type: "EVENT", eventId: f.match.id },
  });
  assert.deepEqual(await offers.getProductStateForOwner(legacy.id, f.owner.id), {
    kind: "LEGACY",
    id: legacy.id,
    context: "GENERAL",
  });
  assert.deepEqual(await requests.getProductStateForOwner(legacyRequest.id, f.owner.id), {
    kind: "LEGACY",
    id: legacyRequest.id,
    context: "MATCHDAY",
  });
  assert.equal((await offers.getPublic(legacy.id))?.destination.type, "EVENT");
  assert.equal(
    (await requests.getForRequester(legacyRequest.id, f.owner.id))?.pickupLocation?.latitude,
    0,
  );
  assert.equal(await offers.updateV2Product(legacy.id, f.owner.id, {}, f.facts), null);
  const direct: Prisma.RideOfferUncheckedCreateInput = {
    driverUserId: f.owner.id,
    context: null,
    productId: "SPLIT_GAS",
    customDestinationLabel: "Fixture",
    originAreaLabel: "Fixture",
    departureAt: future(90),
    totalSeats: 2,
    compensationType: "SPLIT_GAS",
    compensationAmountMinor: 5,
    compensationCurrency: "USD",
    compensationBasis: "PER_SEAT",
  };
  const valid = await db.rideOffer.create({ data: direct });
  for (const change of [
    { productId: "REQUEST_RIDE" },
    { productId: "PICK_ME_UP" },
    { productId: "RIDE_SERVICE" },
    { context: "GENERAL" },
    { productId: null, context: "GENERAL" },
    { customDestinationLabel: null },
    { destinationPlaceId: f.venue.id },
    { customDestinationLatitude: 0 },
    { customDestinationLatitude: 91, customDestinationLongitude: 0 },
    { matchEventId: f.match.id },
    { eventId: f.match.id, customDestinationLabel: null },
    { compensationType: "FREE" },
    { compensationType: "CASH" },
    { compensationCurrency: "GBP" },
    { compensationCurrency: null },
    { compensationBasis: "TOTAL" },
    { compensationAmountMinor: 0 },
    { compensationAmountMinor: -1 },
    { compensationAmountMinor: 2_147_483_648 },
  ] satisfies Partial<Prisma.RideOfferUncheckedCreateInput>[]) {
    await assert.rejects(
      db.rideOffer.create({ data: { ...direct, ...change } }),
      JSON.stringify(change),
    );
  }
  const canonicalOffer = await db.rideOffer.create({
    data: {
      ...direct,
      productId: "HOOMA_RIDE",
      destinationPlaceId: f.venue.id,
      customDestinationLabel: null,
      compensationType: "CASH",
    },
  });
  await assert.rejects(
    db.rideOffer.update({ where: { id: canonicalOffer.id }, data: { productId: "MATCHDAY_RIDE" } }),
    /Ride product identity is immutable/,
  );
  await assert.rejects(
    db.rideOffer.create({
      data: {
        ...direct,
        productId: "MATCHDAY_RIDE",
        destinationPlaceId: f.venue.id,
        customDestinationLabel: null,
        compensationType: "CASH",
        matchEventId: randomUUID(),
      },
    }),
    /foreign key/i,
  );
  const cashOffer = { ...direct, productId: "ON_MY_WAY", compensationType: "CASH" } as const;
  await assert.rejects(db.rideOffer.create({ data: { ...cashOffer, compensationCurrency: null } }));
  await assert.rejects(db.rideOffer.create({ data: { ...cashOffer, productId: "HOOMA_RIDE" } }));
  await assert.rejects(
    db.rideOffer.update({
      where: { id: valid.id },
      data: { context: "GENERAL", productId: null, compensationType: "CASH" },
    }),
  );
  await assert.rejects(
    db.rideOffer.update({ where: { id: legacy.id }, data: { productId: "MATCHDAY_RIDE" } }),
  );
  const request: Prisma.RideRequestUncheckedCreateInput = {
    requesterUserId: f.owner.id,
    context: null,
    productId: "REQUEST_RIDE",
    customDestinationLabel: "Fixture",
    pickupAreaLabel: "Fixture",
    desiredDepartureAt: future(90),
    expiresAt: future(60),
    passengerCount: 1,
    compensationType: "CASH",
    compensationCurrency: "USD",
    compensationAmountMinor: 5,
  };
  for (const change of [
    { productId: "ON_MY_WAY" },
    { productId: "SPLIT_GAS" },
    { productId: "PICK_ME_UP" },
    { productId: "RIDE_SERVICE" },
    { compensationType: "SPLIT_GAS" },
    { compensationCurrency: null },
    { compensationBasis: "PER_SEAT" },
  ] satisfies Partial<Prisma.RideRequestUncheckedCreateInput>[]) {
    await assert.rejects(
      db.rideRequest.create({ data: { ...request, ...change } }),
      JSON.stringify(change),
    );
  }
  await assert.rejects(
    db.rideRequest.update({
      where: { id: legacyRequest.id },
      data: {
        context: null,
        productId: "REQUEST_RIDE",
        eventId: null,
        customDestinationLabel: "Fixture",
      },
    }),
  );
  await assert.rejects(
    db.$executeRaw(
      Prisma.sql`UPDATE "RideOffer" SET "compensationType" = CAST(${"INVALID"} AS "RideCompensationType") WHERE id = ${valid.id}`,
    ),
  );
  assert.equal(
    (await offers.updateStatus(legacy.id, f.owner.id, "CANCELLED"))?.status,
    "CANCELLED",
  );
  assert.equal(
    (await requests.updateStatus(legacyRequest.id, f.owner.id, "CANCELLED"))?.status,
    "CANCELLED",
  );
});

test("R05 locked effective updates preserve concurrent disjoint edits and reject partial or unauthorized writes", async (t) => {
  const f = await createFixture();
  t.after(f.dispose);
  const trip = {
    actor: "OFFER",
    productId: "MATCHDAY_RIDE",
    destination: { type: "PLACE", placeId: f.venue.id },
    matchEventId: f.match.id,
    compensationTerms: free,
  };
  const created = await offers.createV2(f.owner.id, offerCore, trip, f.facts);
  const after = () => offers.getProductStateForOwner(created.id, f.owner.id);
  await Promise.all([
    offers.updateV2Product(created.id, f.owner.id, { matchEventId: null }, f.facts),
    offers.updateV2Product(
      created.id,
      f.owner.id,
      { compensationTerms: { ...cash("TND"), basis: "TOTAL" } },
      f.facts,
    ),
  ]);
  const saved = await after();
  assert.equal(saved?.kind, "V2");
  if (saved?.kind !== "V2") throw new Error("Missing V2 ride");
  assert.equal(saved.trip.matchEventId, null);
  assert.deepEqual(saved.trip.compensationTerms, { ...cash("TND"), basis: "TOTAL" });
  await assert.rejects(
    offers.updateV2Product(
      created.id,
      f.owner.id,
      { matchEventId: f.match.id, compensationTerms: split },
      f.facts,
    ),
    { code: "RIDE_COMPENSATION_INCOMPATIBLE" },
  );
  await assert.rejects(
    offers.updateV2Product(created.id, f.owner.id, { productId: "ON_MY_WAY" }, f.facts),
    { code: "RIDE_PRODUCT_IMMUTABLE" },
  );
  assert.equal(
    await offers.updateV2Product(created.id, f.outsider.id, { matchEventId: f.match.id }, f.facts),
    null,
  );
  assert.equal(await offers.update(created.id, f.owner.id, { context: "GENERAL" }), null);
  assert.deepEqual(await after(), saved);
});

test("R05 Request product edits preserve owner scope and revalidate retained Place state", async (t) => {
  const f = await createFixture();
  t.after(f.dispose);
  const created = await requests.createV2(
    f.owner.id,
    requestCore,
    {
      actor: "REQUEST",
      productId: "HOOMA_RIDE",
      destination: { type: "PLACE", placeId: f.venue.id },
      compensationTerms: free,
    },
    f.facts,
  );
  const updated = await requests.updateV2Product(
    created.id,
    f.owner.id,
    { compensationTerms: cash("USD") },
    f.facts,
  );
  assert.equal(updated?.kind, "V2");
  if (updated?.kind !== "V2") throw new Error("Missing updated V2 Request");
  assert.deepEqual(updated.trip.compensationTerms, cash("USD"));
  await assert.rejects(
    requests.updateV2Product(
      created.id,
      f.owner.id,
      { compensationTerms: free },
      {
        ...f.facts,
        place: {
          placeId: f.venue.id,
          moderationStatus: "APPROVED",
          archived: true,
          latitude: 0,
          longitude: -8,
        },
      },
    ),
    { code: "RIDE_CANONICAL_PLACE_UNAVAILABLE" },
  );
  assert.equal(
    await requests.updateV2Product(created.id, f.outsider.id, { compensationTerms: free }, f.facts),
    null,
  );
  assert.deepEqual(await requests.getProductStateForOwner(created.id, f.owner.id), updated);
});
