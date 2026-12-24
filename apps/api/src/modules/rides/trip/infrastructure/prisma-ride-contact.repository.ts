import type { PrismaClient } from "@hooma/database";
import {
  RIDING,
  setResponsePhoneShared,
  setSeatPhoneShared,
} from "../../matching/infrastructure/ride-phone-shares.js";
import { setOfferPhoneShown } from "../../offers/infrastructure/ride-offer-phone.js";
import type { RideContactRepository } from "../application/ride-contact.service.js";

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

  setOfferShowPhone(rideOfferId: string, driverUserId: string, show: boolean) {
    return setOfferPhoneShown(this.db, rideOfferId, driverUserId, show);
  }

  setOfferPassengerShare(rideOfferId: string, passengerUserId: string, at: Date | null) {
    return setSeatPhoneShared(this.db, rideOfferId, passengerUserId, at);
  }

  setRequestPassengerShare(rideRequestId: string, requesterUserId: string, at: Date | null) {
    return setResponsePhoneShared(this.db, rideRequestId, requesterUserId, at);
  }
}
