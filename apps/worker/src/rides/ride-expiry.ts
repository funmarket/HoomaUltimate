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
    // An Offer that still carries an accepted seat stays OPEN/FULL after pickup time: the driver
    // confirms departure, completes or cancels it. It is excluded here, in the query, so these Offers
    // never occupy the oldest-first batch and delay expiry of the Offers that really are abandoned.
    const dueOffers = await tx.rideOffer.findMany({
      where: {
        status: { in: ["OPEN", "FULL"] },
        departureAt: { lte: now },
        participations: { none: { status: "ACCEPTED" } },
      },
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
        where: {
          id,
          status: offer.status as "OPEN" | "FULL",
          departureAt: { lte: now },
          participations: { none: { status: "ACCEPTED" } },
        },
        data: { status: "EXPIRED", updatedAt: now },
      });
      if (!changed.count) continue;
      expiredOffers++;
      await tx.rideParticipation.updateMany({
        where: { rideOfferId: id, status: { in: ["REQUESTED", "ACCEPTED"] } },
        data: { status: "CANCELLED", cancelledAt: now, cancelReason: "EXPIRED" },
      });
    }
    // Past pickup time a pending request can no longer be accepted; close it on Offers kept alive above.
    await tx.rideParticipation.updateMany({
      where: {
        status: "REQUESTED",
        rideOffer: {
          status: { in: ["OPEN", "FULL"] },
          departureAt: { lte: now },
          participations: { some: { status: "ACCEPTED" } },
        },
      },
      data: { status: "CANCELLED", cancelledAt: now, cancelReason: "EXPIRED" },
    });
    // An OPEN Request expires at expiresAt. Its status is the guard, so a response accepted at the same
    // moment (which moves it to MATCHED) is never expired from under the owner.
    const open = await tx.rideRequest.updateMany({
      where: { status: "OPEN", expiresAt: { lte: now } },
      data: { status: "EXPIRED", updatedAt: now },
    });
    // A MATCHED Request expires too, except one with a selected driver still ACCEPTED: that selection
    // stays live until the owner fulfils or cancels it. A MATCHED Request cannot gain an ACCEPTED
    // response later, so this condition is stable for the statement.
    const matched = await tx.rideRequest.updateMany({
      where: {
        status: "MATCHED",
        expiresAt: { lte: now },
        driverResponses: { none: { status: "ACCEPTED" } },
      },
      data: { status: "EXPIRED", updatedAt: now },
    });
    return { expiredOffers, expiredRequests: open.count + matched.count };
  });
}
