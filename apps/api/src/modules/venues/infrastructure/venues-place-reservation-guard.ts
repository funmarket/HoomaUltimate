import type { PlaceReservationGuard } from "../../places/boundary/place-reservation-guard.js";

export const venuesPlaceReservationGuard: PlaceReservationGuard = {
  async lockAndHasUnendedReservations(tx, placeId) {
    // The caller holds the Place lock. Booking writes take that lock before the listing lock.
    const unended = await tx.venueBooking.count({
      where: {
        status: { in: ["PENDING", "CONFIRMED"] },
        endsAt: { gt: new Date() },
        listing: { placeId },
      },
    });
    return unended > 0;
  },
};
