import type { PrismaClient } from "@hooma/database";
import {
  canViewRideMeetingPoint,
  isAcceptedParticipationLive,
} from "../../shared/domain/ride-policy.js";
import { isSelectedResponseLive } from "@hooma/domain/rides";
import {
  activeMembershipCommunities,
  activeAthletesCommunities,
  communityRequestAudienceWhere,
} from "../../shared/infrastructure/ride-community-audience.js";

export class PrismaRideWhistleBoardReader {
  constructor(private readonly db: PrismaClient) {}

  async legacy(userId: string, ids?: string[]) {
    const selectors = ids
      ? ids.map((rideRequestId) => ({ rideRequestId }))
      : [
          ...(await activeMembershipCommunities(this.db, userId)).map(({ id }) => ({
            communityId: id,
          })),
          ...(await activeAthletesCommunities(this.db, userId)).map(({ id, kind }) => ({
            communityId: id,
            kind,
          })),
        ];
    if (!selectors.length) return [];
    return this.db.rideRequest.findMany({
      where: {
        OR: selectors.map((selector) =>
          communityRequestAudienceWhere({ viewerUserId: userId, ...selector }),
        ),
      },
      select: { id: true, requesterUserId: true },
    });
  }

  async participation(userId: string, ids?: string[]) {
    const rows = await this.db.rideParticipation.findMany({
      where: {
        ...(ids ? { id: { in: ids } } : {}),
        status: "ACCEPTED",
        OR: [{ passengerUserId: userId }, { rideOffer: { driverUserId: userId } }],
      },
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

  async response(userId: string, ids?: string[]) {
    const rows = await this.db.rideRequestDriverResponse.findMany({
      where: {
        ...(ids ? { id: { in: ids } } : {}),
        status: "ACCEPTED",
        OR: [{ driverUserId: userId }, { rideRequest: { requesterUserId: userId } }],
      },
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
