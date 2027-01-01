import {
  canCancelVenueBooking,
  venueBookingStatusAt,
  type VenueBookingStatus,
  type VenueBookingUpdate,
} from "@hooma/contracts/venues";
import { VenueError } from "./venue-error.js";

const MAX_UNDECIDED_PER_LISTING = 3;
const MAX_UNDECIDED_PER_CUSTOMER = 10;

export function venueBookingTarget(
  current: {
    status: VenueBookingStatus;
    revision: number;
    startsAt: Date;
    endsAt: Date;
    expiresAt: Date;
  },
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

  const status = venueBookingStatusAt(current, now);
  const allowed =
    change.status === "CANCELLED"
      ? canCancelVenueBooking({ ...current, status }, isManager ? "OWNER" : "CUSTOMER", now)
      : isManager && status === "PENDING";
  if (!allowed) {
    throw new VenueError(
      409,
      "VENUE_BOOKING_TRANSITION",
      "This action is unavailable for the booking",
    );
  }
  return change.status;
}

/** Undecided requests hold real places, so one customer cannot hold an unlimited number. */
export function requireVenueRequestAllowance(undecided: { listing: number; total: number }) {
  if (
    undecided.listing >= MAX_UNDECIDED_PER_LISTING ||
    undecided.total >= MAX_UNDECIDED_PER_CUSTOMER
  )
    throw new VenueError(
      409,
      "VENUE_REQUEST_LIMIT",
      "Wait for an answer to your earlier requests, or cancel one, before requesting another",
    );
}
