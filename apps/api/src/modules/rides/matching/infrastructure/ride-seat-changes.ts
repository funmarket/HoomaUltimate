import type { RideLifecycleNotification } from "@hooma/contracts/notifications";
import type {
  RideParticipationCancelReason,
  RideParticipationStatus,
} from "@hooma/contracts/rides";
import type { Prisma } from "@hooma/database";
import type { OfferSeats } from "../../offers/infrastructure/offer-seats.js";
import { enqueueRideNotices } from "../../shared/infrastructure/ride-lifecycle-outbox.js";

export function participationStatusData(
  status: RideParticipationStatus,
  now: Date,
  cancelReason: RideParticipationCancelReason | null = null,
) {
  if (status === "ACCEPTED") {
    return { status, respondedAt: now, cancelledAt: null, cancelReason: null, completedAt: null };
  }

  if (status === "REJECTED") return { status, respondedAt: now };

  if (status === "CANCELLED") return { status, cancelledAt: now, cancelReason };

  if (status === "COMPLETED") return { status, completedAt: now };

  return { status };
}

type SeatTransition = {
  readonly id: string;
  readonly attemptNumber: number;
  readonly passengerUserId: string;
  readonly status: string;
};

export function seatNotice(
  rideOfferId: string,
  seat: SeatTransition,
  actorUserId: string,
  driverUserId: string,
  now: Date,
): RideLifecycleNotification {
  return {
    type: "RIDE_OFFER_PARTICIPATION_CHANGED",
    contextType: "RIDE",
    contextId: rideOfferId,
    participationId: seat.id,
    attemptNumber: seat.attemptNumber,
    transitionId: `seat:${seat.id}:${seat.status}`,
    recipientUserId: actorUserId === driverUserId ? seat.passengerUserId : driverUserId,
    actorUserId,
    occurredAt: now.toISOString(),
  };
}

export const offerSeats: OfferSeats = {
  async closeForOffer(tx, { rideOfferId, driverUserId, offerStatus, departedAt, now }) {
    async function changeSeats(
      where: Prisma.RideParticipationWhereInput,
      data: Prisma.RideParticipationUpdateManyMutationInput,
    ) {
      const changed = await tx.rideParticipation.updateManyAndReturn({
        where,
        data,
        select: { id: true, passengerUserId: true, attemptNumber: true, status: true },
      });
      await enqueueRideNotices(
        tx,
        changed.map((seat) => seatNotice(rideOfferId, seat, driverUserId, driverUserId, now)),
      );
    }

    if (offerStatus === "CANCELLED" || offerStatus === "EXPIRED") {
      await changeSeats(
        { rideOfferId, status: { in: ["REQUESTED", "ACCEPTED"] } },
        participationStatusData(
          "CANCELLED",
          now,
          offerStatus === "CANCELLED" ? "DRIVER" : "EXPIRED",
        ),
      );
    } else if (offerStatus === "DEPARTED") {
      // Pending requests are closed when the driver departs without having accepted them.
      await changeSeats(
        { rideOfferId, status: "REQUESTED" },
        participationStatusData("CANCELLED", now, "DRIVER"),
      );
    } else if (offerStatus === "COMPLETED") {
      await changeSeats(
        { rideOfferId, status: "REQUESTED" },
        participationStatusData("CANCELLED", now, "RIDE_ENDED"),
      );
      // An Offer whose departure was recorded (every Offer departed since the instant was introduced) has
      // pickup confirmations to read: boarded seats complete and the rest close as RIDE_ENDED. A historical
      // Offer without a recorded departure has no boarding evidence at all, so its accepted seats complete
      // exactly as before; nothing is inferred and nothing is cancelled on missing evidence. Seats that
      // already completed their own journey are no longer ACCEPTED and are left untouched.
      const boarded: Prisma.RideParticipationWhereInput = {
        OR: [
          { driverConfirmedPickupAt: { not: null } },
          { passengerConfirmedPickupAt: { not: null } },
        ],
      };
      if (departedAt) {
        await changeSeats(
          { rideOfferId, status: "ACCEPTED", ...boarded },
          participationStatusData("COMPLETED", now),
        );
        await changeSeats(
          { rideOfferId, status: "ACCEPTED" },
          participationStatusData("CANCELLED", now, "RIDE_ENDED"),
        );
      } else {
        await changeSeats(
          { rideOfferId, status: "ACCEPTED" },
          participationStatusData("COMPLETED", now),
        );
      }
    }
  },
};
