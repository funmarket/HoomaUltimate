import type { RideOfferStatus } from "@hooma/contracts/rides";
import type { Prisma } from "@hooma/database";

/**
 * What an Offer needs from the seats booked on it. Offers own no seat rows: matching implements this
 * and runs it inside the Offer's own transaction, so an Offer and its seats still change together.
 */
export interface OfferSeats {
  /** Settles the seats of an Offer that has just been cancelled, expired, departed or completed. */
  closeForOffer(
    tx: Prisma.TransactionClient,
    input: {
      readonly rideOfferId: string;
      readonly driverUserId: string;
      readonly offerStatus: RideOfferStatus;
      readonly departedAt: Date | null;
      readonly now: Date;
    },
  ): Promise<void>;
}
