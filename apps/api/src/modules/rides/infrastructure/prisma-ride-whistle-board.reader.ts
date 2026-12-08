import type { PrismaClient } from "@hooma/database";
import { canViewRideMeetingPoint, isAcceptedParticipationLive } from "../domain/ride-policy.js";
import { isSelectedResponseLive } from "../domain/ride-request-response-policy.js";
import { communityRequestAudienceWhere } from "./ride-community-audience.js";

export class PrismaRideWhistleBoardReader {
  constructor(private readonly db: PrismaClient) {}

  legacy(userId: string, ids: string[]) {
    return this.db.rideRequest.findMany({
      where: {
        OR: ids.map((rideRequestId) =>
          communityRequestAudienceWhere({ viewerUserId: userId, rideRequestId }),
        ),
      },
      select: { id: true, requesterUserId: true },
    });
  }

  async participation(userId: string, ids: string[]) {
    const rows = await this.db.rideParticipation.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        status: true,
        passengerUserId: true,
        rideOffer: { select: { status: true, driverUserId: true } },
      },
    });
    return rows.filter(
      (row) =>
        isAcceptedParticipationLive({
          participationStatus: row.status,
          offerStatus: row.rideOffer.status,
        }) &&
        canViewRideMeetingPoint({
          viewerUserId: userId,
          driverUserId: row.rideOffer.driverUserId,
          acceptedPassengerUserId: row.passengerUserId,
        }),
    );
  }

  async response(userId: string, ids: string[]) {
    const rows = await this.db.rideRequestDriverResponse.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        status: true,
        driverUserId: true,
        rideRequest: { select: { status: true, requesterUserId: true } },
      },
    });
    return rows.filter(
      (row) =>
        isSelectedResponseLive({
          responseStatus: row.status,
          requestStatus: row.rideRequest.status,
        }) &&
        (row.driverUserId === userId || row.rideRequest.requesterUserId === userId),
    );
  }
}
