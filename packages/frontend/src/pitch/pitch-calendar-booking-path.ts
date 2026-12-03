import type { PitchAvailableSlot } from "@hooma/contracts/pitch";

export function pitchCalendarBookingPath(slot: PitchAvailableSlot, venueDate: string): string {
  const params = new URLSearchParams({
    placeId: slot.place.id,
    date: venueDate,
    fromTime: slot.localStart,
    toTime: slot.localEnd,
    bookResource: slot.resourceId,
    bookStartsAt: slot.startsAt,
  });
  return `/pitch?${params.toString()}`;
}
