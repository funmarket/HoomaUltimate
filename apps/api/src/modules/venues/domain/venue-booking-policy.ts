import type { VenueBookingStatus, VenueBookingUpdate } from "@hooma/contracts/venues";
import { VenueError } from "./venue-error.js";

export function venueBookingTarget(
  current: { status: VenueBookingStatus; revision: number; startsAt: Date },
  change: VenueBookingUpdate,
  isCustomer: boolean,
  isManager: boolean,
  now: Date,
) {
  if (!isCustomer && !isManager)
    throw new VenueError(404, "VENUE_BOOKING_NOT_FOUND", "Booking not found");
  if (current.revision !== change.revision) {
    throw new VenueError(409, "VENUE_BOOKING_CHANGED", "Booking changed. Reload before continuing");
  }

  const active = current.status === "PENDING" || current.status === "CONFIRMED";
  const cancelling = change.status === "CANCELLED" && active;
  const deciding =
    isManager &&
    current.status === "PENDING" &&
    (change.status === "CONFIRMED" || change.status === "DECLINED");
  if (current.startsAt <= now || (!cancelling && !deciding)) {
    throw new VenueError(
      409,
      "VENUE_BOOKING_TRANSITION",
      "This action is unavailable for the booking",
    );
  }
  return change.status;
}
