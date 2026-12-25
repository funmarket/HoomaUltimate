import {
  acceptedSeatCount,
  lockRideOffer,
  refreshRideOfferCapacityStatus,
} from "../../offers/infrastructure/ride-offer-capacity.js";
import {
  publicRideOfferSelect,
  serializePublicRideOffer,
} from "../../offers/infrastructure/ride-offer-public.js";
import { enqueueRideNotices } from "../../shared/infrastructure/ride-lifecycle-outbox.js";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  RideMineListQuery,
  RideParticipation,
  RideParticipationForPassenger,
  RideParticipationForPassengerList,
  RideParticipationRequestInput,
  RideParticipationStatus,
} from "@hooma/contracts/rides";
import type { RideParticipationRepository } from "../application/ride-participation.repository.js";
import {
  rideParticipationSelect,
  serializeRideParticipation,
} from "../../shared/infrastructure/ride-seat-rows.js";
import { participationStatusData, seatNotice } from "./ride-seat-changes.js";
import {
  assertDriverCanReceivePassenger,
  assertRideParticipationStatusTransition,
  isAcceptedParticipationLive,
} from "../../shared/domain/ride-policy.js";
import { RideError } from "../../shared/domain/ride-error.js";
import {
  readOfferDestinationDropoff,
  readOfferStops,
  type AgreedDropoff,
} from "../../offers/infrastructure/ride-agreed-dropoff.js";

/** The private meeting point belongs to the trip; a reopened seat asks for its old one to be cleared. */
export interface SeatMeetingPoints {
  clear(tx: Prisma.TransactionClient, participationId: string): Promise<void>;
}

const rideParticipationWithOfferSelect = Prisma.validator<Prisma.RideParticipationSelect>()({
  ...rideParticipationSelect,
  rideOffer: { select: publicRideOfferSelect },
});

type RideParticipationForPassengerRow = Prisma.RideParticipationGetPayload<{
  select: typeof rideParticipationWithOfferSelect;
}>;

function serializeRideParticipationForPassenger(
  row: RideParticipationForPassengerRow,
): RideParticipationForPassenger {
  return {
    ...serializeRideParticipation(row),
    offer: serializePublicRideOffer(row.rideOffer),
  };
}

async function agreeDropoff(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  input: RideParticipationRequestInput,
): Promise<AgreedDropoff & { readonly termsVersion: number }> {
  const offer = await tx.rideOffer.findUniqueOrThrow({
    where: { id: rideOfferId },
    select: { termsVersion: true },
  });
  if (offer.termsVersion !== input.termsVersion) {
    throw new RideError(
      "RIDE_OFFER_TERMS_CHANGED",
      "This Ride changed after you opened it. Review the updated details and request again.",
    );
  }
  if (input.dropoffSequence === undefined) {
    const destination = await readOfferDestinationDropoff(tx, rideOfferId);
    if (!destination) {
      throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    }
    return { ...destination, termsVersion: offer.termsVersion };
  }
  const stop = (await readOfferStops(tx, rideOfferId)).find(
    (candidate) => candidate.sequence === input.dropoffSequence,
  );
  if (!stop) {
    throw new RideError("RIDE_DROPOFF_INVALID", "That stop is not on this Ride");
  }
  return {
    label: stop.areaLabel,
    latitude: stop.latitude,
    longitude: stop.longitude,
    placeId: stop.placeId,
    termsVersion: offer.termsVersion,
  };
}

function dropoffWriteData(dropoff: AgreedDropoff | null) {
  return {
    dropoffLabel: dropoff?.label ?? null,
    dropoffLatitude: dropoff?.latitude ?? null,
    dropoffLongitude: dropoff?.longitude ?? null,
    dropoffPlaceId: dropoff?.placeId ?? null,
  };
}

function canActorUpdateParticipation(
  status: RideParticipationStatus,
  actorIsDriver: boolean,
  actorIsPassenger: boolean,
): boolean {
  if (status === "ACCEPTED" || status === "REJECTED") return actorIsDriver;

  // A boarded passenger ends their own journey; the driver completes seats only by ending the ride.
  if (status === "COMPLETED") return actorIsPassenger;

  if (status === "CANCELLED") return actorIsDriver || actorIsPassenger;

  return false;
}

export class PrismaRideParticipationRepository implements RideParticipationRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly meetingPoints: SeatMeetingPoints,
  ) {}

  async requestParticipation(
    rideOfferId: string,
    passengerUserId: string,
    input: RideParticipationRequestInput,
  ): Promise<RideParticipation | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, rideOfferId);
      if (!offer || offer.status !== "OPEN" || offer.departureAt <= new Date()) return null;

      assertDriverCanReceivePassenger(offer.driverUserId, passengerUserId);

      const existingForTerms = await tx.rideParticipation.findUnique({
        where: { rideOfferId_passengerUserId: { rideOfferId, passengerUserId } },
        select: { status: true },
      });
      // Only a new seat, or a cancelled one requested again, agrees to terms. A repeat request on a live seat is
      // idempotent, and a rejected or completed seat is refused below, so neither is checked against the terms.
      const dropoff =
        !existingForTerms || existingForTerms.status === "CANCELLED"
          ? await agreeDropoff(tx, rideOfferId, input)
          : null;

      const existing = await tx.rideParticipation.findUnique({
        where: { rideOfferId_passengerUserId: { rideOfferId, passengerUserId } },
        select: { ...rideParticipationSelect, attemptNumber: true },
      });
      if (existing) {
        // A live request (REQUESTED / ACCEPTED) is returned unchanged: duplicate requests are idempotent.
        if (existing.status === "REQUESTED" || existing.status === "ACCEPTED") {
          return serializeRideParticipation(existing);
        }
        // A cancelled seat (the passenger's own cancel, or the driver removing an accepted seat) may be
        // requested again while the Offer is still bookable (checked above, under the Offer lock). The one
        // row per Offer/passenger is reopened as a fresh REQUESTED, so its private traces are reset: the
        // old meeting point and pickup confirmations belong to the previous seat. A driver rejection
        // (REJECTED) and a completed seat are never reopened.
        if (existing.status !== "CANCELLED") return null;
        await this.meetingPoints.clear(tx, existing.id);
        // The reopen reuses this row, so the superseded attempt's facts are preserved first (same transaction).
        // Location is deliberately not archived: the meeting point stays private to the seat it belonged to.
        await tx.rideParticipationAttempt.create({
          data: {
            participationId: existing.id,
            passengerUserId: existing.passengerUserId,
            attemptNumber: existing.attemptNumber,
            dropoffLabel: existing.dropoffLabel,
            agreedTermsVersion: existing.agreedTermsVersion,
            seatCount: existing.seatCount,
            requestedAt: existing.requestedAt,
            respondedAt: existing.respondedAt,
            cancelledAt: existing.cancelledAt,
            cancelReason: existing.cancelReason,
            driverConfirmedPickupAt: existing.driverConfirmedPickupAt,
            passengerConfirmedPickupAt: existing.passengerConfirmedPickupAt,
          },
        });
        const reopened = await tx.rideParticipation.update({
          where: { id: existing.id },
          data: {
            status: "REQUESTED",
            seatCount: input.seatCount,
            attemptNumber: { increment: 1 },
            agreedTermsVersion: dropoff?.termsVersion ?? null,
            ...dropoffWriteData(dropoff),
            requestedAt: new Date(),
            respondedAt: null,
            cancelledAt: null,
            cancelReason: null,
            completedAt: null,
            driverConfirmedPickupAt: null,
            passengerConfirmedPickupAt: null,
          },
          select: { ...rideParticipationSelect, attemptNumber: true },
        });
        await enqueueRideNotices(tx, [
          seatNotice(
            rideOfferId,
            reopened,
            passengerUserId,
            offer.driverUserId,
            reopened.requestedAt,
          ),
        ]);
        return serializeRideParticipation(reopened);
      }

      const participation = await tx.rideParticipation.create({
        data: {
          rideOfferId,
          passengerUserId,
          seatCount: input.seatCount,
          agreedTermsVersion: dropoff?.termsVersion ?? null,
          ...dropoffWriteData(dropoff),
        },
        select: { ...rideParticipationSelect, attemptNumber: true },
      });

      await enqueueRideNotices(tx, [
        seatNotice(
          rideOfferId,
          participation,
          passengerUserId,
          offer.driverUserId,
          participation.requestedAt,
        ),
      ]);
      return serializeRideParticipation(participation);
    });
  }

  async listForPassenger(
    passengerUserId: string,
    input: RideMineListQuery,
  ): Promise<RideParticipationForPassengerList> {
    const rows = await this.db.rideParticipation.findMany({
      where: { passengerUserId },
      orderBy: [{ requestedAt: "desc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.participationCursor ? { cursor: { id: input.participationCursor }, skip: 1 } : {}),
      select: rideParticipationWithOfferSelect,
    });

    return {
      items: rows.slice(0, input.limit).map(serializeRideParticipationForPassenger),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  async getForPassenger(
    rideOfferId: string,
    passengerUserId: string,
  ): Promise<RideParticipation | null> {
    const row = await this.db.rideParticipation.findUnique({
      where: { rideOfferId_passengerUserId: { rideOfferId, passengerUserId } },
      select: rideParticipationSelect,
    });

    return row ? serializeRideParticipation(row) : null;
  }

  async updateParticipationStatus(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly status: RideParticipationStatus;
  }): Promise<RideParticipation | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, input.rideOfferId);
      if (
        !offer ||
        (input.status === "ACCEPTED" &&
          (offer.status !== "OPEN" || offer.departureAt <= new Date()))
      )
        return null;

      const participation = await tx.rideParticipation.findFirst({
        where: { id: input.participationId, rideOfferId: input.rideOfferId },
        select: { ...rideParticipationSelect, attemptNumber: true },
      });
      if (!participation) return null;

      const actorIsDriver = offer.driverUserId === input.actorUserId;
      const actorIsPassenger = participation.passengerUserId === input.actorUserId;
      if (!canActorUpdateParticipation(input.status, actorIsDriver, actorIsPassenger)) return null;

      // A passenger's own journey completion is idempotent: a retry returns the settled seat unchanged.
      if (input.status === "COMPLETED" && participation.status === "COMPLETED") {
        return serializeRideParticipation(participation);
      }

      // Either pickup confirmation means the passenger is on board.
      const boarded =
        participation.driverConfirmedPickupAt !== null ||
        participation.passengerConfirmedPickupAt !== null;
      const underway =
        offer.status === "DEPARTED" && participation.status === "ACCEPTED" && boarded;
      // Ending a journey needs a boarded seat on a departed ride. After departure a boarded passenger ends
      // their journey instead of cancelling it; before departure a seat can still be cancelled, even if
      // pickup was already confirmed. The driver may still remove a seat.
      if (input.status === "COMPLETED" && !underway) return null;
      if (input.status === "CANCELLED" && actorIsPassenger && underway) return null;

      // A driver ending a REQUESTED seat is a rejection, whichever endpoint was used: only a passenger's own
      // cancel, or the driver removing an accepted seat, leaves a seat that may be requested again.
      const targetStatus: RideParticipationStatus =
        input.status === "CANCELLED" && actorIsDriver && participation.status === "REQUESTED"
          ? "REJECTED"
          : input.status;

      assertRideParticipationStatusTransition(participation.status, targetStatus);

      if (input.status === "ACCEPTED") {
        const acceptedSeats = await acceptedSeatCount(tx, input.rideOfferId, participation.id);
        if (acceptedSeats + participation.seatCount > offer.totalSeats) return null;
      }

      const now = new Date();
      const updated = await tx.rideParticipation.update({
        where: { id: participation.id },
        data: participationStatusData(
          targetStatus,
          now,
          targetStatus === "CANCELLED" ? (actorIsDriver ? "DRIVER" : "PASSENGER") : null,
        ),
        select: { ...rideParticipationSelect, attemptNumber: true },
      });

      if (input.status === "ACCEPTED" || input.status === "CANCELLED") {
        await refreshRideOfferCapacityStatus(tx, input.rideOfferId);
      }

      if (participation.status !== updated.status) {
        await enqueueRideNotices(tx, [
          seatNotice(input.rideOfferId, updated, input.actorUserId, offer.driverUserId, now),
        ]);
      }
      return serializeRideParticipation(updated);
    });
  }

  /**
   * Pickup confirmation. Each party writes only its own timestamp: a repeat never overwrites it, and clearing
   * touches only the caller's own side. Allowed only while the accepted participation is live (ACCEPTED on an
   * OPEN, FULL or DEPARTED Offer), under the same Offer lock as acceptance, departure and completion.
   */
  async setPickupConfirmation(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly confirmed: boolean;
  }): Promise<RideParticipation | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, input.rideOfferId);
      if (!offer) return null;
      const participation = await tx.rideParticipation.findFirst({
        where: { id: input.participationId, rideOfferId: input.rideOfferId },
        select: rideParticipationSelect,
      });
      if (!participation) return null;
      if (
        !isAcceptedParticipationLive({
          participationStatus: participation.status,
          offerStatus: offer.status,
        })
      )
        return null;

      const side =
        offer.driverUserId === input.actorUserId
          ? "driverConfirmedPickupAt"
          : participation.passengerUserId === input.actorUserId
            ? "passengerConfirmedPickupAt"
            : null;
      if (!side) return null;

      const current = participation[side];
      if (input.confirmed ? current !== null : current === null) {
        return serializeRideParticipation(participation);
      }
      const updated = await tx.rideParticipation.update({
        where: { id: participation.id },
        data: { [side]: input.confirmed ? new Date() : null },
        select: rideParticipationSelect,
      });
      return serializeRideParticipation(updated);
    });
  }
}
