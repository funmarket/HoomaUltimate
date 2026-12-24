import {
  RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
  type RideLifecycleNotification,
} from "@hooma/contracts/notifications";
import { Prisma, type PrismaClient } from "@hooma/database";

export interface RideExpiryResult {
  readonly expiredOffers: number;
  readonly expiredRequests: number;
}

/** Rows one sweep may close per category; the next run takes the rest, oldest first. */
const EXPIRY_BATCH = 500;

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
    const notices: RideLifecycleNotification[] = [];
    async function closeExpiredSeats(where: Prisma.RideParticipationWhereInput) {
      const seats = await tx.rideParticipation.updateManyAndReturn({
        where,
        data: { status: "CANCELLED", cancelledAt: now, cancelReason: "EXPIRED" },
        select: { id: true, attemptNumber: true, passengerUserId: true, rideOfferId: true },
      });
      for (const seat of seats) {
        notices.push({
          type: "RIDE_OFFER_PARTICIPATION_CHANGED",
          contextType: "RIDE",
          contextId: seat.rideOfferId,
          participationId: seat.id,
          attemptNumber: seat.attemptNumber,
          recipientUserId: seat.passengerUserId,
          actorUserId: null,
          transitionId: `seat:${seat.id}:CANCELLED`,
          occurredAt: now.toISOString(),
        });
      }
    }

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
      await closeExpiredSeats({ rideOfferId: id, status: { in: ["REQUESTED", "ACCEPTED"] } });
    }
    // Past pickup time a pending request can no longer be accepted; close it on Offers kept alive above.
    const pendingSeats = {
      status: "REQUESTED",
      rideOffer: {
        status: { in: ["OPEN", "FULL"] },
        departureAt: { lte: now },
        participations: { some: { status: "ACCEPTED" } },
      },
    } satisfies Prisma.RideParticipationWhereInput;
    const seats = await tx.rideParticipation.findMany({
      where: pendingSeats,
      orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
      take: EXPIRY_BATCH,
      select: { id: true },
    });
    if (seats.length) {
      await closeExpiredSeats({ id: { in: seats.map(({ id }) => id) }, ...pendingSeats });
    }

    // The batch is only a candidate list: the write repeats the full condition, so a Request that
    // changed in between is left alone.
    async function expireRequests(where: Prisma.RideRequestWhereInput) {
      const due = await tx.rideRequest.findMany({
        where,
        orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
        take: EXPIRY_BATCH,
        select: { id: true },
      });
      if (!due.length) return [];
      return tx.rideRequest.updateManyAndReturn({
        where: { id: { in: due.map(({ id }) => id) }, ...where },
        data: { status: "EXPIRED", updatedAt: now },
        select: { id: true, requesterUserId: true },
      });
    }
    // An OPEN Request expires at expiresAt. Its status is the guard, so a response accepted at the same
    // moment (which moves it to MATCHED) is never expired from under the owner.
    const open = await expireRequests({ status: "OPEN", expiresAt: { lte: now } });
    // A MATCHED Request expires too, except one with a selected driver still ACCEPTED: that selection
    // stays live until the owner fulfils or cancels it. A MATCHED Request cannot gain an ACCEPTED
    // response later, so this condition is stable for the statement.
    const matched = await expireRequests({
      status: "MATCHED",
      expiresAt: { lte: now },
      driverResponses: { none: { status: "ACCEPTED" } },
    });
    for (const request of [...open, ...matched]) {
      notices.push({
        type: "RIDE_REQUEST_EXPIRED",
        contextType: "RIDE_REQUEST_RESPONSE",
        contextId: request.id,
        recipientUserId: request.requesterUserId,
        actorUserId: null,
        transitionId: `request:${request.id}:EXPIRED`,
        occurredAt: now.toISOString(),
      });
    }
    if (notices.length) {
      await tx.outboxEvent.createMany({
        data: notices.map((payload) => ({
          topic: RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
          aggregateType: payload.contextType === "RIDE" ? "RideOffer" : "RideRequest",
          aggregateId: payload.contextId,
          payload,
        })),
      });
    }
    return { expiredOffers, expiredRequests: open.length + matched.length };
  });
}
