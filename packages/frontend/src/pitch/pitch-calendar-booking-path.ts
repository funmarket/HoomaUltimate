import type { PitchPublicAvailableSlot, PitchRentalQuote } from "@hooma/contracts/pitch";
import { pitchCalendarDateKey } from "./pitch-calendar-time";

export function pitchCalendarBookingPath(
  placeId: string,
  venueDate: string,
  resourceId: string,
  slot: PitchPublicAvailableSlot,
  timeZone: string,
): string {
  const params = new URLSearchParams({
    calendarIntent: "1",
    placeId,
    date: venueDate,
    fromTime: slot.localStart,
    // Search expresses the end of the selected venue date as 24:00.
    toTime: slot.localEnd === "00:00" ? "24:00" : slot.localEnd,
    bookResource: resourceId,
    bookStartsAt: slot.startsAt,
    bookEndsAt: slot.endsAt,
    bookDurationMinutes: String(slot.durationMinutes),
    bookTimeZone: timeZone,
  });
  return `/pitch?${params.toString()}`;
}

export function matchesPitchCalendarBookingIntent(
  params: URLSearchParams,
  slot: Pick<
    PitchRentalQuote,
    "placeId" | "resourceId" | "startsAt" | "endsAt" | "durationMinutes" | "timeZone"
  >,
): boolean {
  const start = new Date(slot.startsAt);
  return (
    params.get("placeId") === slot.placeId &&
    params.get("bookResource") === slot.resourceId &&
    Date.parse(params.get("bookStartsAt") ?? "") === start.getTime() &&
    Date.parse(params.get("bookEndsAt") ?? "") === Date.parse(slot.endsAt) &&
    params.get("bookDurationMinutes") === String(slot.durationMinutes) &&
    params.get("bookTimeZone") === slot.timeZone &&
    params.get("date") === pitchCalendarDateKey(start, slot.timeZone)
  );
}
