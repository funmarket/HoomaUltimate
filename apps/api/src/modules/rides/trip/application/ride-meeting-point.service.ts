import type { RideMeetingPointInput } from "@hooma/contracts/rides";
import { requireRideOfferOwner } from "../../offers/application/ride-offer-owner.js";
import type { RideOfferRepository } from "../../offers/application/ride-offer.repository.js";
import { RideError } from "../../shared/domain/ride-error.js";
import { renderRideMapPreviewSvgImage, type RideMapPreviewImage } from "./ride-map-preview.js";
import type { RideMeetingPointRepository } from "./ride-meeting-point.repository.js";

/** The private meeting point of an accepted seat, and who may coordinate around it. */
export class RideMeetingPointService {
  constructor(
    private readonly offers: Pick<RideOfferRepository, "getForOwner">,
    private readonly meetingPoints: RideMeetingPointRepository,
  ) {}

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
}
