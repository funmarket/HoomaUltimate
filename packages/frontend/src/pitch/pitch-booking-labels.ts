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

/**
 * Reservation instants are shown in the viewer's device time zone (the runtime default). The
 * stored booking is the exact instant and the venue zone stays authoritative for opening hours and
 * slot selection, so this is presentation only.
 */
export function pitchBookingWhen(booking: PitchBookingReadItem): string {
  return new Date(booking.startsAt).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

export interface PitchReservationTimeLabel {
  /** Date and time range in the device zone, with the zone name. */
  readonly device: string;
  /** The same range in the venue zone, only when it differs from what the device shows. */
  readonly venue: string | null;
}

function pitchRange(startsAt: Date, endsAt: Date, timeZone?: string, locale?: string): string {
  const zone = timeZone ? { timeZone } : {};
  const day = (date: Date) => date.toLocaleDateString(locale, { ...zone, dateStyle: "full" });
  const zoneName = (date: Date) =>
    new Intl.DateTimeFormat(locale, { ...zone, timeZoneName: "short" })
      .formatToParts(date)
      .find((part) => part.type === "timeZoneName")?.value ?? "";
  const clock = (date: Date, withZone: boolean) =>
    date.toLocaleTimeString(locale, {
      ...zone,
      hour: "numeric",
      minute: "2-digit",
      ...(withZone ? { timeZoneName: "short" as const } : {}),
    });
  // The zone name follows the end time. When a daylight-saving change falls inside the
  // reservation the two ends are in different offsets, so each end names its own.
  const startDay = day(startsAt);
  const endDay = day(endsAt);
  const shiftsOffset = zoneName(startsAt) !== zoneName(endsAt);
  const start = clock(startsAt, shiftsOffset);
  const end = clock(endsAt, true);
  return startDay === endDay
    ? `${startDay}, ${start}–${end}`
    : `${startDay}, ${start} – ${endDay}, ${end}`;
}

export function pitchReservationTimeLabel(
  startsAtIso: string,
  endsAtIso: string,
  venueTimeZone: string | null,
  locale?: string,
): PitchReservationTimeLabel {
  const startsAt = new Date(startsAtIso);
  const endsAt = new Date(endsAtIso);
  const device = pitchRange(startsAt, endsAt, undefined, locale);
  const venue = venueTimeZone ? pitchRange(startsAt, endsAt, venueTimeZone, locale) : null;
  return { device, venue: venue && venue !== device ? venue : null };
}

export function pitchTelHref(phone: string): string {
  return `tel:${phone.replace(/[^+\d]/g, "")}`;
}
