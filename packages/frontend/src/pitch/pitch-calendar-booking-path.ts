import type { PitchPublicCalendarTimedSlot } from "@hooma/contracts/pitch";

export function pitchCalendarBookingPath(
  placeId: string,
  venueDate: string,
  resourceId: string,
  slot: Extract<PitchPublicCalendarTimedSlot, { readonly status: "AVAILABLE" }>,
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
  });
  return `/pitch?${params.toString()}`;
}
