import type { PitchPublicCalendarTimedSlot } from "@hooma/contracts/pitch";

export function pitchCalendarBookingPath(
  placeId: string,
  venueDate: string,
  resourceId: string,
  slot: Extract<PitchPublicCalendarTimedSlot, { readonly status: "AVAILABLE" }>,
): string {
  const params = new URLSearchParams({
    placeId,
    date: venueDate,
    fromTime: slot.localStart,
    toTime: slot.localEnd,
    bookResource: resourceId,
    bookStartsAt: slot.startsAt,
  });
  return `/pitch?${params.toString()}`;
}
