import assert from "node:assert/strict";
import test from "node:test";
import { getDatabaseClient } from "@hooma/database";
import { RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC } from "@hooma/contracts/rides";
import { PrismaAuditWriter } from "../apps/api/src/modules/audit/infrastructure/prisma-audit-writer.js";
import { PrismaRideDriverProfileRepository } from "../apps/api/src/modules/rides/infrastructure/prisma-ride-driver-profile.repository.js";
import { cleanupEndedRideListings } from "../apps/worker/src/rides/ride-retention.js";

test("Ride retention prunes expired records and exact offer media but keeps active rides and completed facts", async () => {
  const db = getDatabaseClient();
  const previousOnlyDriver = await db.user.create({ data: {} });
  const driver = await db.user.create({ data: {} });
  const passenger = await db.user.create({ data: {} });
  const past = new Date(Date.now() - 86_400_000);
  const offer = (status: "EXPIRED" | "FULL" | "COMPLETED", driverUserId = driver.id) =>
    db.rideOffer.create({
      data: {
        driverUserId,
        context: "GENERAL",
        originAreaLabel: "Test pickup",
        customDestinationLabel: "Test destination",
        departureAt: past,
        totalSeats: 1,
        status,
        ...(status === "COMPLETED" && { completedAt: past }),
      },
    });
  const request = (status: "EXPIRED" | "MATCHED" | "COMPLETED") =>
    db.rideRequest.create({
      data: {
        requesterUserId: passenger.id,
        context: "GENERAL",
        pickupAreaLabel: "Test pickup",
        customDestinationLabel: "Test destination",
        desiredDepartureAt: past,
        expiresAt: past,
        passengerCount: 1,
        status,
      },
    });
  const fixtureIds: string[] = [];
  try {
    const soleOffer = await offer("EXPIRED", previousOnlyDriver.id);
    fixtureIds.push(soleOffer.id);
    const profiles = new PrismaRideDriverProfileRepository(db, new PrismaAuditWriter(db));
    assert.equal(await profiles.hasQualifyingDriverActivity(previousOnlyDriver.id), true);
    const [
      expiredOffer,
      activeOffer,
      completedOffer,
      expiredRequest,
      activeRequest,
      completedRequest,
    ] = await Promise.all([
      offer("EXPIRED"),
      offer("FULL"),
      offer("COMPLETED"),
      request("EXPIRED"),
      request("MATCHED"),
      request("COMPLETED"),
    ]);
    fixtureIds.push(
      expiredOffer.id,
      activeOffer.id,
      completedOffer.id,
      expiredRequest.id,
      activeRequest.id,
      completedRequest.id,
    );
    await db.rideParticipation.create({
      data: {
        rideOfferId: activeOffer.id,
        passengerUserId: passenger.id,
        seatCount: 1,
        status: "ACCEPTED",
      },
    });
    await db.rideRequestDriverResponse.createMany({
      data: [activeRequest, completedRequest].map(({ id }) => ({
        rideRequestId: id,
        driverUserId: driver.id,
        status: "ACCEPTED",
      })),
    });
    const photos = [expiredOffer, activeOffer, completedOffer].map(({ id }, index) => ({
      id: `photo-${index}`,
      rideOfferId: id,
      objectKey: `ride-offer-vehicles/${id}/photo-${index}`,
      contentType: "image/png",
      sizeBytes: 100,
    }));
    await db.rideOfferVehiclePhoto.createMany({ data: photos });
    const pending = await db.outboxEvent.create({
      data: {
        topic: "test.pending-ride",
        aggregateType: "RideRequest",
        aggregateId: expiredRequest.id,
        payload: {},
      },
    });
    await cleanupEndedRideListings(db);
    assert.ok(await db.rideRequest.findUnique({ where: { id: expiredRequest.id } }));
    await db.outboxEvent.update({ where: { id: pending.id }, data: { status: "DELIVERED" } });
    await cleanupEndedRideListings(db);
    await cleanupEndedRideListings(db);
    assert.equal(await db.rideOffer.findUnique({ where: { id: expiredOffer.id } }), null);
    assert.equal(await db.rideOffer.findUnique({ where: { id: soleOffer.id } }), null);
    assert.equal(await profiles.hasQualifyingDriverActivity(previousOnlyDriver.id), true);
    assert.equal(await db.rideRequest.findUnique({ where: { id: expiredRequest.id } }), null);
    assert.equal(
      await db.rideOffer.count({ where: { id: { in: [activeOffer.id, completedOffer.id] } } }),
      2,
    );
    assert.equal(
      await db.rideRequest.count({
        where: { id: { in: [activeRequest.id, completedRequest.id] } },
      }),
      2,
    );
    const remainingPhotos = await db.rideOfferVehiclePhoto.findMany({
      where: { rideOffer: { driverUserId: driver.id } },
    });
    assert.deepEqual(
      remainingPhotos.map(({ id }) => id),
      ["photo-1"],
    );
    const cleanups = await db.outboxEvent.findMany({
      where: {
        topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
        aggregateId: { in: photos.map((p) => p.rideOfferId) },
      },
    });
    assert.deepEqual(
      cleanups.map((event) => (event.payload as { objectKey: string }).objectKey).sort(),
      [photos[0]!.objectKey, photos[2]!.objectKey].sort(),
    );
  } finally {
    await db.outboxEvent.deleteMany({ where: { aggregateId: { in: fixtureIds } } });
    await db.user.deleteMany({
      where: { id: { in: [driver.id, passenger.id, previousOnlyDriver.id] } },
    });
  }
});
