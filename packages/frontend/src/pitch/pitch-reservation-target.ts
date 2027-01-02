import type { PitchAvailableSlot, PitchPublicCalendarTimedSlot } from "@hooma/contracts/pitch";

/**
 * The narrow description of one field time a customer is about to reserve. Both the
 * availability search and the venue calendar resolve to it, so one reservation flow serves both.
 */
export interface PitchReservationTarget {
  readonly placeId: string;
  readonly placeName: string;
  /** Venue phone when the host already has it; `undefined` means not known yet. */
  readonly placePhone?: string | null;
  readonly resourceId: string;
  readonly resourceName: string;
  readonly startsAt: string;
  readonly durationMinutes: number;
  readonly slotDurationMinutes?: number;
  readonly localStart: string;
  readonly localEnd: string;
}

export function pitchReservationTargetKey(target: PitchReservationTarget): string {
  return `${target.resourceId}:${target.startsAt}`;
}

export function pitchReservationTargetFromSlot(slot: PitchAvailableSlot): PitchReservationTarget {
  return {
    placeId: slot.place.id,
    placeName: slot.place.name,
    resourceId: slot.resourceId,
    resourceName: slot.resourceName,
    startsAt: slot.startsAt,
    durationMinutes: slot.slotDurationMinutes,
    slotDurationMinutes: slot.slotDurationMinutes,
    localStart: slot.localStart,
    localEnd: slot.localEnd,
  };
}

export function pitchReservationTargetFromCalendarSlot(
  venue: {
    readonly placeId: string;
    readonly placeName: string;
    readonly placePhone?: string | null;
  },
  resource: { readonly resourceId: string; readonly resourceName: string },
  slot: Extract<PitchPublicCalendarTimedSlot, { readonly status: "AVAILABLE" }>,
): PitchReservationTarget {
  return {
    ...venue,
    ...resource,
    startsAt: slot.startsAt,
    durationMinutes: slot.durationMinutes,
    slotDurationMinutes: slot.durationMinutes,
    localStart: slot.localStart,
    localEnd: slot.localEnd,
  };
}

/** Intent is advisory; the quote API rechecks the entire requested interval. */
export function pitchReservationDuration(
  target: PitchReservationTarget,
  value: string | null,
): number {
  const step = target.slotDurationMinutes ?? target.durationMinutes;
  const minutes = Number(value);
  return Number.isInteger(minutes) && minutes >= step && minutes <= 1440 && minutes % step === 0
    ? minutes
    : step;
}
