import type {
  PitchRateRule,
  PitchRentalCurrency,
  PitchRentalQuote,
  PitchRentalQuoteRequest,
  PitchResourceScheduleEntry,
  PitchWeekday,
} from "@hooma/contracts/pitch";
import { resolvePitchRate } from "./pitch-rate-policy.js";
import {
  expandPitchScheduleInterval,
  pitchIntervalsOverlap,
  pitchVenueDateTimeFromInstant,
  pitchWeekdayForVenueDate,
} from "./pitch-schedule-time.js";

export type PitchRentalQuoteFacts = {
  readonly place: {
    readonly id: string;
    readonly countryCode: string | null;
    readonly timeZone: string | null;
  };
  readonly resource: {
    readonly id: string;
    readonly slotDurationMinutes: number;
    readonly baseRateMinor: number | null;
    readonly currency: PitchRentalCurrency | null;
  };
  readonly schedules: readonly PitchResourceScheduleEntry[];
  readonly rateRules: readonly PitchRateRule[];
};

export type PitchRentalConflict = {
  readonly startsAt: Date;
  readonly endsAt: Date;
};

export type PitchRentalQuoteOutcome =
  | { readonly kind: "QUOTED"; readonly quote: PitchRentalQuote }
  | {
      readonly kind:
        | "VENUE_SETUP_REQUIRED"
        | "INVALID_START_TIME"
        | "INVALID_DURATION"
        | "OUTSIDE_SCHEDULE"
        | "TIME_PASSED"
        | "PRICE_NOT_CONFIGURED"
        | "SLOT_BLOCKED";
    };

export function calculatePitchRentalQuote(
  facts: PitchRentalQuoteFacts,
  request: PitchRentalQuoteRequest,
  conflicts: readonly PitchRentalConflict[],
  now: Date,
): PitchRentalQuoteOutcome {
  const { place, resource } = facts;
  if (!place.countryCode || !place.timeZone) return { kind: "VENUE_SETUP_REQUIRED" };
  if (
    !Number.isInteger(resource.slotDurationMinutes) ||
    resource.slotDurationMinutes <= 0 ||
    !Number.isInteger(request.durationMinutes) ||
    request.durationMinutes <= 0 ||
    request.durationMinutes > 1440 ||
    request.durationMinutes % resource.slotDurationMinutes !== 0
  ) {
    return { kind: "INVALID_DURATION" };
  }
  const startsAt = new Date(request.startsAt);
  if (
    !Number.isFinite(startsAt.getTime()) ||
    startsAt.getUTCSeconds() !== 0 ||
    startsAt.getUTCMilliseconds() !== 0
  ) {
    return { kind: "INVALID_START_TIME" };
  }
  if (startsAt <= now) return { kind: "TIME_PASSED" };
  const localStart = pitchVenueDateTimeFromInstant(startsAt, place.timeZone);
  if (!localStart) return { kind: "VENUE_SETUP_REQUIRED" };
  const weekday = pitchWeekdayForVenueDate(localStart.date);
  const endMinute = localStart.minute + request.durationMinutes;
  if (!weekday || endMinute > 1440) return { kind: "OUTSIDE_SCHEDULE" };
  const interval = expandPitchScheduleInterval({
    venueDate: localStart.date,
    startMinute: localStart.minute,
    endMinute,
    timeZone: place.timeZone,
  });
  if (!interval || interval.startsAt.getTime() !== startsAt.getTime()) {
    return { kind: "INVALID_START_TIME" };
  }
  if (!scheduleCovers(facts.schedules, weekday, localStart.minute, endMinute)) {
    return { kind: "OUTSIDE_SCHEDULE" };
  }
  const startsOnSlotBoundary = facts.schedules.some(
    (schedule) =>
      schedule.weekday === weekday &&
      localStart.minute >= schedule.startMinute &&
      localStart.minute < schedule.endMinute &&
      (localStart.minute - schedule.startMinute) % resource.slotDurationMinutes === 0,
  );
  if (!startsOnSlotBoundary) return { kind: "INVALID_START_TIME" };
  if (
    conflicts.some((conflict) =>
      pitchIntervalsOverlap(interval.startsAt, interval.endsAt, conflict.startsAt, conflict.endsAt),
    )
  ) {
    return { kind: "SLOT_BLOCKED" };
  }
  if (resource.baseRateMinor === null || resource.currency === null) {
    return { kind: "PRICE_NOT_CONFIGURED" };
  }

  let priceByMinute = 0;
  for (let minute = localStart.minute; minute < endMinute; minute += 1) {
    const rate = resolvePitchRate({
      baseRateMinor: resource.baseRateMinor,
      rules: facts.rateRules,
      weekday,
      localMinute: minute,
    });
    if (rate === null) return { kind: "PRICE_NOT_CONFIGURED" };
    priceByMinute += rate;
  }
  const amountMinor = Math.floor((priceByMinute + 30) / 60);

  return {
    kind: "QUOTED",
    quote: {
      placeId: place.id,
      resourceId: resource.id,
      startsAt: interval.startsAt.toISOString(),
      endsAt: interval.endsAt.toISOString(),
      durationMinutes: request.durationMinutes,
      amountMinor,
      currency: resource.currency,
      countryCode: place.countryCode,
      timeZone: place.timeZone,
    },
  };
}

function scheduleCovers(
  schedules: readonly PitchResourceScheduleEntry[],
  weekday: PitchWeekday,
  startsAtMinute: number,
  endsAtMinute: number,
): boolean {
  let coveredUntil = startsAtMinute;
  const matchingSchedules = schedules
    .filter((entry) => entry.weekday === weekday)
    .slice()
    .sort((left, right) => left.startMinute - right.startMinute);
  for (const schedule of matchingSchedules) {
    if (schedule.endMinute <= coveredUntil) continue;
    if (schedule.startMinute > coveredUntil) return false;
    coveredUntil = schedule.endMinute;
    if (coveredUntil >= endsAtMinute) return true;
  }
  return false;
}

export function pitchBookingFitsSchedule(
  schedules: readonly PitchResourceScheduleEntry[],
  booking: PitchRentalConflict & { readonly durationMinutes: number },
  timeZone: string,
  slotDurationMinutes: number,
): boolean {
  const localStart = pitchVenueDateTimeFromInstant(booking.startsAt, timeZone);
  if (!localStart || !Number.isInteger(booking.durationMinutes) || booking.durationMinutes <= 0) {
    return false;
  }
  const weekday = pitchWeekdayForVenueDate(localStart.date);
  const endMinute = localStart.minute + booking.durationMinutes;
  if (!weekday || endMinute > 1440) return false;
  const expected = expandPitchScheduleInterval({
    venueDate: localStart.date,
    startMinute: localStart.minute,
    endMinute,
    timeZone,
  });
  if (
    !expected ||
    expected.startsAt.getTime() !== booking.startsAt.getTime() ||
    expected.endsAt.getTime() !== booking.endsAt.getTime() ||
    !scheduleCovers(schedules, weekday, localStart.minute, endMinute)
  ) {
    return false;
  }
  return schedules.some(
    (schedule) =>
      schedule.weekday === weekday &&
      localStart.minute >= schedule.startMinute &&
      localStart.minute < schedule.endMinute &&
      Number.isInteger(slotDurationMinutes) &&
      slotDurationMinutes > 0 &&
      booking.durationMinutes % slotDurationMinutes === 0 &&
      (localStart.minute - schedule.startMinute) % slotDurationMinutes === 0,
  );
}
