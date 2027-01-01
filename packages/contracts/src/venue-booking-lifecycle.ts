import type { VenueBookingStatus } from "./venues.js";

const HOUR_MS = 3_600_000;
/** How long a venue has to answer a request before it stops holding the place. */
export const VENUE_REQUEST_HOLD_MS = 48 * HOUR_MS;
const SINGLE_VISIT_MS = 24 * HOUR_MS;

export function venueRequestExpiry(requestedAt: Date, startsAt: Date): Date {
  return new Date(Math.min(requestedAt.getTime() + VENUE_REQUEST_HOLD_MS, startsAt.getTime()));
}

/** An unanswered request reads as expired from its deadline on, without a background writer. */
export function venueBookingStatusAt(
  booking: { status: VenueBookingStatus; expiresAt: Date },
  now: Date,
): VenueBookingStatus {
  return booking.status === "PENDING" && booking.expiresAt <= now ? "EXPIRED" : booking.status;
}

/**
 * A venue can end a confirmed booking until it is over. A customer can cancel until it starts;
 * passes, memberships and stays longer than a day can also be ended while they run.
 */
export function canCancelVenueBooking(
  booking: { status: VenueBookingStatus; startsAt: Date | string; endsAt: Date | string },
  viewer: "CUSTOMER" | "OWNER",
  now: Date,
): boolean {
  const startsAt = new Date(booking.startsAt).getTime();
  const endsAt = new Date(booking.endsAt).getTime();
  if (booking.status === "PENDING") return startsAt > now.getTime();
  if (booking.status !== "CONFIRMED") return false;
  if (startsAt > now.getTime()) return true;
  return endsAt > now.getTime() && (viewer === "OWNER" || endsAt - startsAt > SINGLE_VISIT_MS);
}
