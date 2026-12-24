import type { RideMeetingPoint, RideMeetingPointInput } from "@hooma/contracts/rides";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { SeatMeetingPoints } from "../../matching/infrastructure/prisma-ride-participation.repository.js";
import { lockRideOffer } from "../../offers/infrastructure/ride-offer-capacity.js";
import {
  canViewRideMeetingPoint,
  isAcceptedParticipationLive,
} from "../../shared/domain/ride-policy.js";
import type { RideMeetingPointRepository } from "../application/ride-meeting-point.repository.js";

const rideMeetingPointSelect = Prisma.validator<Prisma.RideMeetingPointSelect>()({
  id: true,
  participationId: true,
  label: true,
  latitude: true,
  longitude: true,
  createdAt: true,
  updatedAt: true,
});

type RideMeetingPointRow = Prisma.RideMeetingPointGetPayload<{
  select: typeof rideMeetingPointSelect;
}>;

function serializeRideMeetingPoint(row: RideMeetingPointRow): RideMeetingPoint {
  return {
    id: row.id,
    participationId: row.participationId,
    label: row.label,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/** A reopened seat starts without the meeting point of the booking it replaces. */
export const seatMeetingPoints: SeatMeetingPoints = {
  async clear(tx, participationId) {
    await tx.rideMeetingPoint.deleteMany({ where: { participationId } });
  },
};

export class PrismaRideMeetingPointRepository implements RideMeetingPointRepository {
  constructor(private readonly db: PrismaClient) {}

  async upsertForParticipation(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly driverUserId: string;
    readonly meetingPoint: RideMeetingPointInput;
  }): Promise<RideMeetingPoint | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, input.rideOfferId);
      if (
        !offer ||
        offer.driverUserId !== input.driverUserId ||
        !["OPEN", "FULL"].includes(offer.status) ||
        offer.departureAt <= new Date()
      )
        return null;
      const participation = await tx.rideParticipation.findFirst({
        where: {
          id: input.participationId,
          rideOfferId: input.rideOfferId,
          status: "ACCEPTED",
          rideOffer: {
            driverUserId: input.driverUserId,
            status: { in: ["OPEN", "FULL"] },
            departureAt: { gt: new Date() },
          },
        },
        select: { id: true },
      });
      if (!participation) return null;

      const meetingPoint = await tx.rideMeetingPoint.upsert({
        where: { participationId: input.participationId },
        create: {
          participationId: input.participationId,
          label: input.meetingPoint.label,
          latitude: input.meetingPoint.latitude ?? null,
          longitude: input.meetingPoint.longitude ?? null,
        },
        update: {
          label: input.meetingPoint.label,
          latitude: input.meetingPoint.latitude ?? null,
          longitude: input.meetingPoint.longitude ?? null,
        },
        select: rideMeetingPointSelect,
      });

      return serializeRideMeetingPoint(meetingPoint);
    });
  }

  async getForAuthorizedViewer(input: {
    readonly participationId: string;
    readonly viewerUserId: string;
  }): Promise<RideMeetingPoint | null> {
    const row = await this.db.rideMeetingPoint.findUnique({
      where: { participationId: input.participationId },
      select: {
        ...rideMeetingPointSelect,
        participation: {
          select: {
            status: true,
            passengerUserId: true,
            rideOffer: { select: { driverUserId: true, status: true } },
          },
        },
      },
    });
    if (
      !row ||
      !isAcceptedParticipationLive({
        participationStatus: row.participation.status,
        offerStatus: row.participation.rideOffer.status,
      })
    ) {
      return null;
    }

    const allowed = canViewRideMeetingPoint({
      viewerUserId: input.viewerUserId,
      driverUserId: row.participation.rideOffer.driverUserId,
      acceptedPassengerUserId: row.participation.passengerUserId,
    });

    return allowed ? serializeRideMeetingPoint(row) : null;
  }

  async canUseParticipationCoordination(input: {
    readonly participationId: string;
    readonly viewerUserId: string;
  }): Promise<boolean> {
    const row = await this.db.rideParticipation.findUnique({
      where: { id: input.participationId },
      select: {
        status: true,
        passengerUserId: true,
        rideOffer: { select: { driverUserId: true, status: true } },
      },
    });
    if (
      !row ||
      !isAcceptedParticipationLive({
        participationStatus: row.status,
        offerStatus: row.rideOffer.status,
      })
    ) {
      return false;
    }
    return canViewRideMeetingPoint({
      viewerUserId: input.viewerUserId,
      driverUserId: row.rideOffer.driverUserId,
      acceptedPassengerUserId: row.passengerUserId,
    });
  }
}
