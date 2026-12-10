import type { PitchBookingReadItem } from "@hooma/contracts/pitch";
import { formatPitchHourlyRate } from "./pricing";

export type PitchBookingStateClass =
  "pending" | "cancelled" | "completed" | "paid" | "unpaid" | "free";

/** Single source of the customer/owner-facing lifecycle label for a booking read item. */
export function pitchBookingStatusLabel(booking: PitchBookingReadItem): string {
  const owner = booking.viewerRole === "OWNER";
  if (booking.status === "CANCELLED") {
    if (booking.cancelReason === "VENUE_NEVER_CONFIRMED") return "Closed · never confirmed";
    if (booking.cancelledByRole === "CUSTOMER")
      return owner ? "Cancelled by customer" : "Cancelled by you";
    if (booking.cancelledByRole === "OWNER")
      return owner ? "Cancelled by you" : "Cancelled by venue";
    return "Cancelled";
  }
  if (booking.status === "COMPLETED") return booking.noShowAt ? "No-show recorded" : "Completed";
  if (booking.confirmedAt === null) return "Awaiting confirmation";
  if (booking.paymentStatus === "PAID") return "Confirmed · paid";
  if (booking.paymentStatus === "UNPAID") return "Confirmed · unpaid";
  return "Confirmed · free";
}

export function pitchBookingStateClass(booking: PitchBookingReadItem): PitchBookingStateClass {
  if (booking.status === "CANCELLED") return "cancelled";
  if (booking.status === "COMPLETED") return "completed";
  if (booking.confirmedAt === null) return "pending";
  if (booking.paymentStatus === "PAID") return "paid";
  if (booking.paymentStatus === "UNPAID") return "unpaid";
  return "free";
}

export function pitchBookingPrice(booking: PitchBookingReadItem): string {
  return booking.quotedPriceMinor === 0
    ? "Free"
    : `${formatPitchHourlyRate(booking.quotedPriceMinor, booking.quotedCurrency)} ${booking.quotedCurrency}`;
}

/** A venue-time start, used wherever a reservation is listed. */
export function pitchBookingWhen(booking: PitchBookingReadItem): string {
  return new Date(booking.startsAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: booking.place.timeZone ?? "UTC",
  });
}

export function pitchTelHref(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, "")}`;
}
