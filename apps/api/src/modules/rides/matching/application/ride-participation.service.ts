import type {
  RideParticipationRequestInput,
  RideParticipationStatus,
} from "@hooma/contracts/rides";
import { RideError } from "../../shared/domain/ride-error.js";
import { requireRideOfferOwner } from "../../offers/application/ride-offer-owner.js";
import type { RideOfferRepository } from "../../offers/application/ride-offer.repository.js";
import type { RideParticipationRepository } from "./ride-participation.repository.js";
import { withRidePolicy } from "../../shared/application/ride-with-policy.js";

/**
 * Passenger seats on a Ride Offer: the participation lifecycle and pickup confirmation. Offer
 * ownership stays with the Offer repository; this service only asks it who the owner is.
 */
export class RideParticipationService {
  constructor(
    private readonly offers: Pick<RideOfferRepository, "getForOwner">,
    private readonly participations: RideParticipationRepository,
  ) {}

  async requestParticipation(
    passengerUserId: string,
    rideOfferId: string,
    input: RideParticipationRequestInput,
  ) {
    return withRidePolicy(async () => {
      const participation = await this.participations.requestParticipation(
        rideOfferId,
        passengerUserId,
        input,
      );
      if (!participation) {
        // REJECTED is terminal and final, so reading it after the refusal cannot race a state change.
        const previous = await this.participations.getForPassenger(rideOfferId, passengerUserId);
        if (previous?.status === "REJECTED") {
          throw new RideError(
            "RIDE_PARTICIPATION_REJECTED",
            "The driver declined this request; it cannot be requested again for this Ride",
          );
        }
        throw new RideError(
          "RIDE_PARTICIPATION_NOT_AVAILABLE",
          "Ride offer is not open for participation",
        );
      }
      return participation;
    });
  }

  async getMyParticipation(passengerUserId: string, rideOfferId: string) {
    const participation = await this.participations.getForPassenger(rideOfferId, passengerUserId);
    if (!participation) {
      throw new RideError("RIDE_PARTICIPATION_NOT_FOUND", "Ride participation not found");
    }
    return participation;
  }

  acceptParticipation(driverUserId: string, rideOfferId: string, participationId: string) {
    return this.driverSetParticipationStatus(
      driverUserId,
      rideOfferId,
      participationId,
      "ACCEPTED",
    );
  }

  rejectParticipation(driverUserId: string, rideOfferId: string, participationId: string) {
    return this.driverSetParticipationStatus(
      driverUserId,
      rideOfferId,
      participationId,
      "REJECTED",
    );
  }

  /** A boarded passenger ends their own journey; it affects only that participation. */
  async completeJourney(passengerUserId: string, rideOfferId: string, participationId: string) {
    return withRidePolicy(async () => {
      const participation = await this.participations.updateParticipationStatus({
        rideOfferId,
        participationId,
        actorUserId: passengerUserId,
        status: "COMPLETED",
      });
      if (!participation) {
        throw new RideError(
          "RIDE_JOURNEY_NOT_AVAILABLE",
          "Only a boarded passenger can end their journey on a ride that has departed",
        );
      }
      return participation;
    });
  }

  async cancelParticipation(actorUserId: string, rideOfferId: string, participationId: string) {
    return withRidePolicy(async () => {
      const participation = await this.participations.updateParticipationStatus({
        rideOfferId,
        participationId,
        actorUserId,
        status: "CANCELLED",
      });
      if (!participation) {
        throw new RideError(
          "RIDE_PARTICIPATION_CANCEL_FORBIDDEN",
          "This participation cannot be cancelled now",
        );
      }
      return participation;
    });
  }

  confirmPickup(actorUserId: string, rideOfferId: string, participationId: string) {
    return this.setPickupConfirmation(actorUserId, rideOfferId, participationId, true);
  }

  clearPickupConfirmation(actorUserId: string, rideOfferId: string, participationId: string) {
    return this.setPickupConfirmation(actorUserId, rideOfferId, participationId, false);
  }

  private async setPickupConfirmation(
    actorUserId: string,
    rideOfferId: string,
    participationId: string,
    confirmed: boolean,
  ) {
    const participation = await this.participations.setPickupConfirmation({
      rideOfferId,
      participationId,
      actorUserId,
      confirmed,
    });
    if (!participation) {
      throw new RideError(
        "RIDE_PICKUP_NOT_AVAILABLE",
        "Pickup can be confirmed only by the driver or passenger of a live accepted seat",
      );
    }
    return participation;
  }

  private async driverSetParticipationStatus(
    driverUserId: string,
    rideOfferId: string,
    participationId: string,
    status: Extract<RideParticipationStatus, "ACCEPTED" | "REJECTED">,
  ) {
    await requireRideOfferOwner(this.offers, driverUserId, rideOfferId);

    return withRidePolicy(async () => {
      const participation = await this.participations.updateParticipationStatus({
        rideOfferId,
        participationId,
        actorUserId: driverUserId,
        status,
      });
      if (!participation) {
        throw new RideError(
          "RIDE_PARTICIPATION_STATUS_NOT_CHANGED",
          "Ride participation status could not be changed",
        );
      }
      return participation;
    });
  }
}
