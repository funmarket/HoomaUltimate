import type { Prisma } from "@hooma/database";
import { PrismaVenuePlacesReader } from "../modules/places/infrastructure/prisma-venue-places.reader.js";
import { venueBookingWhistleParties } from "../modules/venues/infrastructure/venue-booking-whistle.persistence.js";

const places = new PrismaVenuePlacesReader();

/** For the Worker: Venues' own answer on who may still be told about a booking Whistle. */
export function readVenueBookingWhistleParties(
  tx: Prisma.TransactionClient,
  bookingId: string,
  now = new Date(),
) {
  return venueBookingWhistleParties(tx, places, bookingId, now);
}
