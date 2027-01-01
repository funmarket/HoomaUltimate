import type { PlaceReservationGuard } from "../../places/boundary/place-reservation-guard.js";
import { holdingVenueBooking } from "./venue-booking-holds.persistence.js";

export const venuesPlaceReservationGuard: PlaceReservationGuard = {
  async lockAndHasUnendedReservations(tx, placeId) {
    // The caller holds the Place lock. Booking writes take that lock before the listing lock.
    const now = new Date();
    const unended = await tx.venueBooking.count({
      where: {
        AND: [holdingVenueBooking(now)],
        endsAt: { gt: now },
        listing: { placeId },
      },
    });
    return unended > 0;
  },
};
