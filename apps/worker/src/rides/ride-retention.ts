import { RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC } from "@hooma/contracts/rides";
import { type Prisma, type PrismaClient } from "@hooma/database";

const BATCH_SIZE = 100;
const expiredOffers = {
  status: { in: ["EXPIRED", "CANCELLED"] },
  participations: { none: { status: { in: ["ACCEPTED", "COMPLETED"] } } },
} satisfies Prisma.RideOfferWhereInput;
const finishedOfferMedia = {
  status: "COMPLETED",
  vehiclePhoto: { isNot: null },
  participations: { none: { status: "ACCEPTED" } },
} satisfies Prisma.RideOfferWhereInput;
const offerWhere: Prisma.RideOfferWhereInput = {
  OR: [expiredOffers, finishedOfferMedia],
  participations: { none: { driverReports: { some: {} } } },
};
const requestWhere: Prisma.RideRequestWhereInput = {
  status: { in: ["EXPIRED", "CANCELLED"] },
  driverResponses: {
    none: { OR: [{ status: "ACCEPTED" }, { driverReports: { some: {} } }] },
  },
};

const unsettledNotice = (aggregateType: "RideOffer" | "RideRequest", aggregateId: string) =>
  ({
    aggregateType,
    aggregateId,
    status: { in: ["PENDING", "PROCESSING"] },
  }) satisfies Prisma.OutboxEventWhereInput;

/** Keep accepted rides and evidence behind completed Ride stats/reports; remove terminal listings with no such dependency. */
export async function cleanupEndedRideListings(database: PrismaClient) {
  const [offers, requests] = await Promise.all([
    database.rideOffer.findMany({
      where: offerWhere,
      orderBy: [{ departureAt: "asc" }, { id: "asc" }],
      take: BATCH_SIZE,
      select: { id: true },
    }),
    database.rideRequest.findMany({
      where: requestWhere,
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      take: BATCH_SIZE,
      select: { id: true },
    }),
  ]);

  let removedOffers = 0;
  let removedRequests = 0;
  let queuedPhotos = 0;
  for (const { id } of offers) {
    const result = await database.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "RideOffer" WHERE id = ${id} FOR UPDATE SKIP LOCKED
      `;
      if (!locked.length) return null;
      const current = await tx.rideOffer.findFirst({
        where: { ...offerWhere, id },
        select: {
          status: true,
          driverUserId: true,
          vehiclePhoto: { select: { id: true, objectKey: true } },
        },
      });
      if (!current || (await tx.outboxEvent.count({ where: unsettledNotice("RideOffer", id) })))
        return null;

      const photo = current.vehiclePhoto;
      // Legacy or mismatched keys need inspection, not blind cascading deletion of metadata.
      if (photo && photo.objectKey !== `ride-offer-vehicles/${id}/${photo.id}`) return null;
      if (photo) {
        await tx.rideOfferVehiclePhoto.delete({ where: { id: photo.id } });
        await tx.outboxEvent.create({
          data: {
            topic: RIDE_VEHICLE_PHOTO_DELETE_OBJECT_TOPIC,
            aggregateType: "RideOfferVehiclePhoto",
            aggregateId: id,
            payload: { rideOfferId: id, photoId: photo.id, objectKey: photo.objectKey },
          },
        });
      }
      const removeOffer = current.status !== "COMPLETED";
      if (removeOffer) {
        await tx.archivedRideDriverActivity.createMany({
          data: { userId: current.driverUserId },
          skipDuplicates: true,
        });
        await tx.rideOffer.delete({ where: { id } });
      }
      return { removeOffer, photo: Boolean(photo) };
    });
    if (result?.removeOffer) removedOffers++;
    if (result?.photo) queuedPhotos++;
  }

  for (const { id } of requests) {
    const removed = await database.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "RideRequest" WHERE id = ${id} FOR UPDATE SKIP LOCKED
      `;
      if (
        !locked.length ||
        (await tx.outboxEvent.count({ where: unsettledNotice("RideRequest", id) }))
      )
        return false;
      const result = await tx.rideRequest.deleteMany({ where: { ...requestWhere, id } });
      return result.count > 0;
    });
    if (removed) removedRequests++;
  }
  return { removedOffers, removedRequests, queuedPhotos };
}
