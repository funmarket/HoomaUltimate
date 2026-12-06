import { Prisma, type PrismaClient } from "@hooma/database";

export interface RideExpiryResult {
  readonly expiredOffers: number;
  readonly expiredRequests: number;
}

export async function expireDueRides(
  database: PrismaClient,
  now = new Date(),
): Promise<RideExpiryResult> {
  return database.$transaction(async (tx) => {
    const dueOffers = await tx.rideOffer.findMany({
      where: { status: { in: ["OPEN", "FULL"] }, departureAt: { lte: now } },
      orderBy: [{ departureAt: "asc" }, { id: "asc" }],
      take: 100,
      select: { id: true },
    });
    let expiredOffers = 0;
    for (const { id } of dueOffers) {
      const locked = await tx.$queryRaw<Array<{ id: string; status: string; departureAt: Date }>>(
        Prisma.sql`SELECT id, status, "departureAt" AS "departureAt" FROM "RideOffer" WHERE id = ${id} FOR UPDATE`,
      );
      const offer = locked[0];
      if (!offer || !["OPEN", "FULL"].includes(offer.status) || offer.departureAt > now) continue;
      const changed = await tx.rideOffer.updateMany({
        where: { id, status: offer.status as "OPEN" | "FULL", departureAt: { lte: now } },
        data: { status: "EXPIRED", updatedAt: now },
      });
      if (!changed.count) continue;
      expiredOffers++;
      await tx.rideParticipation.updateMany({
        where: { rideOfferId: id, status: { in: ["REQUESTED", "ACCEPTED"] } },
        data: { status: "CANCELLED", cancelledAt: now },
      });
    }
    const requests = await tx.rideRequest.updateMany({
      where: { status: { in: ["OPEN", "MATCHED"] }, expiresAt: { lte: now } },
      data: { status: "EXPIRED", updatedAt: now },
    });
    // Replies still waiting on a request that just expired are no longer actionable.
    await tx.rideRequestLiftResponse.updateMany({
      where: { status: "PENDING", rideRequest: { status: "EXPIRED" } },
      data: { status: "SUPERSEDED", resolvedAt: now },
    });
    return { expiredOffers, expiredRequests: requests.count };
  });
}
