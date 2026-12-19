import type {
  RideMeetingPointInput,
  RideParticipationRequestInput,
  RideParticipationStatus,
} from "@hooma/contracts/rides";
import { RideError } from "../domain/ride-error.js";
import { renderRideMapPreviewSvgImage, type RideMapPreviewImage } from "./ride-map-preview.js";
import { requireRideOfferOwner } from "./ride-offer-owner.js";
import type {
  RideMeetingPointRepository,
  RideOfferRepository,
  RideParticipationRepository,
} from "./ride-offer.repository.js";
import { withRidePolicy } from "./ride-with-policy.js";

/**
 * Passenger seats on a Ride Offer and their private meeting point: the participation lifecycle,
 * pickup confirmation and the authorized meeting-point reads. Offer ownership stays with the
 * Offer repository; this service only asks it who the owner is.
 */
export class RideParticipationService {
  constructor(
    private readonly offers: Pick<RideOfferRepository, "getForOwner">,
    private readonly participations: RideParticipationRepository,
    private readonly meetingPoints: RideMeetingPointRepository,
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

  async upsertMeetingPoint(
    driverUserId: string,
    rideOfferId: string,
    participationId: string,
    meetingPoint: RideMeetingPointInput,
  ) {
    await requireRideOfferOwner(this.offers, driverUserId, rideOfferId);

    const saved = await this.meetingPoints.upsertForParticipation({
      rideOfferId,
      participationId,
      driverUserId,
      meetingPoint,
    });
    if (!saved) {
      throw new RideError(
        "RIDE_MEETING_POINT_NOT_AVAILABLE",
        "Meeting point requires an accepted participation",
      );
    }
    return saved;
  }

  async getMeetingPoint(viewerUserId: string, participationId: string) {
    const meetingPoint = await this.meetingPoints.getForAuthorizedViewer({
      participationId,
      viewerUserId,
    });
    if (!meetingPoint) {
      throw new RideError(
        "RIDE_MEETING_POINT_FORBIDDEN",
        "Ride meeting point is visible only to the driver and accepted passenger",
      );
    }
    return meetingPoint;
  }

  async getMeetingPointMapPreview(
    viewerUserId: string,
    participationId: string,
  ): Promise<RideMapPreviewImage> {
    const meetingPoint = await this.getMeetingPoint(viewerUserId, participationId);
    const coordinates =
      meetingPoint.latitude !== null && meetingPoint.longitude !== null
        ? { latitude: meetingPoint.latitude, longitude: meetingPoint.longitude }
        : null;
    return renderRideMapPreviewSvgImage({
      badge: "PRIVATE EXACT PREVIEW",
      title: meetingPoint.label,
      subtitle: "Visible only to the driver and accepted passenger",
      callout: meetingPoint.label,
      privacyNote:
        meetingPoint.latitude !== null && meetingPoint.longitude !== null
          ? "Schematic preview only; coordinates are available through the authorized Ride view."
          : "Coordinates are unavailable; exact meeting point label only.",
      coordinates,
    });
  }

  async requireParticipationWhistle(viewerUserId: string, participationId: string): Promise<void> {
    const allowed = await this.meetingPoints.canUseParticipationCoordination({
      participationId,
      viewerUserId,
    });
    if (!allowed) {
      throw new RideError(
        "RIDE_PARTICIPATION_WHISTLE_FORBIDDEN",
        "Ride Whistle is open only to the driver and the accepted passenger",
      );
    }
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
