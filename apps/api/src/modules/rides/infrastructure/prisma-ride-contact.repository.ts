import type { PrismaClient } from "@hooma/database";
import type { RideContactRepository } from "../application/ride-contact.service.js";

const RIDING = ["ACCEPTED", "COMPLETED"] as const;

export class PrismaRideContactRepository implements RideContactRepository {
  constructor(private readonly db: PrismaClient) {}

  async getOffer(rideOfferId: string) {
    const offer = await this.db.rideOffer.findUnique({
      where: { id: rideOfferId },
      select: {
        driverUserId: true,
        status: true,
        departureAt: true,
        showPhone: true,
        participations: {
          where: { status: { in: [...RIDING] } },
          select: { passengerUserId: true, requestedAt: true, passengerPhoneSharedAt: true },
        },
      },
    });
    if (!offer) return null;
    const { participations, ...state } = offer;
    return {
      ...state,
      // A cancelled seat is reused when requested again; an older choice belongs to that earlier booking.
      passengers: participations.map((row) => ({
        userId: row.passengerUserId,
        shared:
          row.passengerPhoneSharedAt !== null && row.passengerPhoneSharedAt >= row.requestedAt,
      })),
    };
  }

  async getRequest(rideRequestId: string) {
    const request = await this.db.rideRequest.findUnique({
      where: { id: rideRequestId },
      select: {
        requesterUserId: true,
        status: true,
        desiredDepartureAt: true,
        driverResponses: {
          where: { status: "ACCEPTED" },
          select: { driverUserId: true, passengerPhoneSharedAt: true },
          take: 1,
        },
      },
    });
    if (!request) return null;
    const { driverResponses, ...state } = request;
    const accepted = driverResponses[0];
    return {
      ...state,
      match: accepted
        ? {
            driverUserId: accepted.driverUserId,
            shared: accepted.passengerPhoneSharedAt !== null,
          }
        : null,
    };
  }

  async setOfferShowPhone(rideOfferId: string, driverUserId: string, show: boolean) {
    const { count } = await this.db.rideOffer.updateMany({
      where: { id: rideOfferId, driverUserId },
      data: { showPhone: show },
    });
    return count === 1;
  }

  async setOfferPassengerShare(rideOfferId: string, passengerUserId: string, at: Date | null) {
    const { count } = await this.db.rideParticipation.updateMany({
      where: { rideOfferId, passengerUserId, status: { in: [...RIDING] } },
      data: { passengerPhoneSharedAt: at },
    });
    return count === 1;
  }

  async setRequestPassengerShare(rideRequestId: string, requesterUserId: string, at: Date | null) {
    const { count } = await this.db.rideRequestDriverResponse.updateMany({
      where: { rideRequestId, status: "ACCEPTED", rideRequest: { requesterUserId } },
      data: { passengerPhoneSharedAt: at },
    });
    return count === 1;
  }
}
