import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { getDatabaseClient } from "@hooma/database";

const [phase, evidencePath] = process.argv.slice(2);
if (!["before", "after", "restored"].includes(phase) || !evidencePath) {
  throw new Error(
    "Usage: node scripts/verify-ride-v2-upgrade.mjs before|after|restored /path/to/snapshot",
  );
}
const url = new URL(process.env.DATABASE_URL ?? "");
if (
  url.hostname !== "127.0.0.1" ||
  url.pathname !== (phase === "restored" ? "/r05_restored" : "/r05_upgrade")
) {
  throw new Error("This routine only accepts the disposable loopback database named r05_upgrade");
}

const db = getDatabaseClient();
const prefix = "r05-upgrade";
const owner = `${prefix}-owner`;
const passenger = `${prefix}-passenger`;
const event = `${prefix}-event`;
const place = `${prefix}-place`;
const community = `${prefix}-community`;
const offer = `${prefix}-offer`;
const request = `${prefix}-request`;
const participation = `${prefix}-participation`;
const photo = `${prefix}-photo`;
const date = new Date("2026-06-12T12:00:00Z");
const updatedAt = new Date("2026-06-12T11:00:00Z");

async function seed() {
  const select = { id: true };
  await db.$transaction(async (tx) => {
    for (const id of [owner, passenger]) await tx.user.create({ data: { id }, select });
    await tx.place.create({
      data: {
        id: place,
        slug: place,
        name: "Fixture Place",
        address: "Fixture address",
        suggestedByUserId: owner,
      },
      select,
    });
    await tx.event.create({
      data: {
        id: event,
        type: "PLAY",
        title: "Legacy event",
        startsAt: date,
        createdByUserId: owner,
        placeId: place,
      },
      select,
    });
    await tx.community.create({
      data: { id: community, slug: community, name: "Fixture Community", createdByUserId: owner },
      select,
    });
    await tx.rideOffer.create({
      data: {
        id: offer,
        driverUserId: owner,
        context: "MATCHDAY",
        eventId: event,
        originAreaLabel: "Fixture origin",
        originLocationLabel: "Private origin",
        originLatitude: 0,
        originLongitude: 9,
        departureAt: date,
        totalSeats: 2,
        status: "COMPLETED",
        compensationType: "CASH",
        compensationCurrency: "TND",
        compensationAmountMinor: 5000,
        compensationBasis: "PER_SEAT",
        updatedAt,
      },
      select,
    });
    await tx.rideRequest.create({
      data: {
        id: request,
        requesterUserId: owner,
        context: "GENERAL",
        destinationPlaceId: place,
        pickupAreaLabel: "Fixture pickup",
        pickupLocationLabel: "Private pickup",
        pickupLatitude: -5,
        pickupLongitude: 0,
        desiredDepartureAt: date,
        expiresAt: date,
        passengerCount: 1,
        audienceScope: "COMMUNITY",
        status: "OPEN",
        compensationType: "CASH",
        compensationCurrency: "USD",
        compensationAmountMinor: 750,
        updatedAt,
      },
      select,
    });
    await tx.rideRequestCommunityAudience.create({
      data: { rideRequestId: request, communityId: community },
    });
    await tx.rideParticipation.create({
      data: {
        id: participation,
        rideOfferId: offer,
        passengerUserId: passenger,
        seatCount: 1,
        status: "COMPLETED",
      },
      select,
    });
    await tx.rideMeetingPoint.create({
      data: {
        participationId: participation,
        label: "Private meeting point",
        latitude: 0,
        longitude: 1,
      },
      select,
    });
    await tx.rideOfferVehiclePhoto.create({
      data: {
        id: photo,
        rideOfferId: offer,
        objectKey: `ride-offer-vehicles/${offer}/${photo}`,
        contentType: "image/png",
        sizeBytes: 8,
      },
      select,
    });
    await tx.rideOfferWaypoint.create({
      data: { rideOfferId: offer, sequence: 0, placeId: place, areaLabel: "Fixture waypoint" },
      select,
    });
  });
}

async function snapshot() {
  const [row] = await db.$queryRaw`
    SELECT
      (SELECT to_jsonb(o) - 'productId' - 'matchEventId' FROM "RideOffer" o WHERE id = ${offer}) AS offer,
      (SELECT to_jsonb(r) - 'productId' - 'matchEventId' FROM "RideRequest" r WHERE id = ${request}) AS request,
      (SELECT to_jsonb(p) FROM "RideParticipation" p WHERE id = ${participation}) AS participation,
      (SELECT to_jsonb(m) FROM "RideMeetingPoint" m WHERE "participationId" = ${participation}) AS meeting,
      (SELECT to_jsonb(a) FROM "RideRequestCommunityAudience" a WHERE "rideRequestId" = ${request}) AS audience,
      (SELECT to_jsonb(f) FROM "RideOfferVehiclePhoto" f WHERE id = ${photo}) AS photo,
      (SELECT to_jsonb(w) FROM "RideOfferWaypoint" w WHERE "rideOfferId" = ${offer}) AS waypoint
  `;
  assert.equal(Object.values(row).filter(Boolean).length, 7);
  return row;
}

try {
  if (phase !== "after") {
    const [{ exists }] = await db.$queryRaw`SELECT EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'RideOffer' AND column_name = 'productId')`;
    assert.equal(exists, false, "expected the actual pre-R05 schema");
    if (phase === "before") await seed();
  }
  if (phase === "restored") {
    assert.deepEqual(await snapshot(), JSON.parse(await readFile(evidencePath, "utf8")));
    console.log("Restored pre-R05 snapshot: seven original rows visible and no V2 columns.");
  } else if (phase === "before") {
    const value = JSON.stringify(await snapshot());
    await writeFile(evidencePath, value, { flag: "wx" });
    console.log(
      "Pre-R05: seven fixture rows snapshotted, SHA-256",
      createHash("sha256").update(value).digest("hex"),
    );
  } else {
    const old = await readFile(evidencePath, "utf8");
    assert.deepEqual(await snapshot(), JSON.parse(old));
    const identities = await db.$queryRaw`
      SELECT "productId", "matchEventId" FROM "RideOffer" WHERE id = ${offer}
      UNION ALL SELECT "productId", "matchEventId" FROM "RideRequest" WHERE id = ${request}
    `;
    assert.deepEqual(
      identities,
      Array.from({ length: 2 }, () => ({ productId: null, matchEventId: null })),
    );
    const constraints = await db.$queryRaw`
      SELECT conname, convalidated FROM pg_constraint
      WHERE conname IN ('RideOffer_product_shape_check', 'RideRequest_product_shape_check',
        'RideOffer_matchEventId_fkey', 'RideRequest_matchEventId_fkey', 'RideOffer_compensation_terms_check')
    `;
    assert.equal(constraints.length, 5);
    assert.ok(constraints.every((constraint) => constraint.convalidated));
    await db.$transaction([
      db.rideOffer.delete({ where: { id: offer } }),
      db.rideRequest.delete({ where: { id: request } }),
      db.event.delete({ where: { id: event } }),
      db.place.delete({ where: { id: place } }),
      db.community.delete({ where: { id: community } }),
      db.user.deleteMany({ where: { id: { in: [owner, passenger] } } }),
    ]);
    console.log(
      "R05: seven rows and relationships identical, no inferred products, five validated constraints; fixtures removed.",
    );
  }
} finally {
  await db.$disconnect();
}
