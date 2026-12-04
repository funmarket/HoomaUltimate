import {
  pitchOwnerCalendarDayQuerySchema,
  pitchOwnerCalendarMonthQuerySchema,
  pitchPublicAvailabilityQuerySchema,
  type PitchOwnerCalendarDay,
  type PitchOwnerCalendarMonth,
  type PitchOwnerCalendarSlot,
  type PitchPublicAvailability,
  type PitchPublicCalendarSchedule,
  type PitchPublicCalendarMonth,
} from "@hooma/contracts/pitch";
import type {
  PitchCalendarRange,
  PitchCalendarRepository,
  PitchCalendarSource,
  PitchOwnerCalendarSnapshot,
  PitchPublicCalendarSnapshot,
} from "./pitch-calendar.repository.js";
import { PitchCalendarError } from "./pitch-calendar.error.js";
import {
  expandPitchScheduleInterval,
  pitchVenueDateTimeFromInstant,
  pitchWeekdayForVenueDate,
  calculatePitchRentalQuote,
  resolvePitchRate,
  type PitchRentalQuoteFacts,
  type PitchRentalConflict,
} from "@hooma/domain/pitch";

const DAY_MS = 24 * 60 * 60 * 1000;
const LAST_FOUR_DIGIT_UTC_INSTANT = Date.parse("9999-12-31T23:59:59.999Z");

function validDate(date: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return false;
  const value = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return (
    value.getUTCFullYear() === Number(match[1]) &&
    value.getUTCMonth() + 1 === Number(match[2]) &&
    value.getUTCDate() === Number(match[3])
  );
}

function datesInMonth(month: string): string[] {
  const [yearText, monthText] = month.split("-");
  const year = Number(yearText);
  const monthIndex = Number(monthText) - 1;
  const length = new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
  return Array.from({ length }, (_, index) => `${month}-${String(index + 1).padStart(2, "0")}`);
}

function addDays(date: string, count: number): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year!, month! - 1, day! + count)).toISOString().slice(0, 10);
}

function queryRange(date: string): { readonly startsAt: Date; readonly endsAt: Date } {
  const [year, month, day] = date.split("-").map(Number);
  const anchor = Date.UTC(year!, month! - 1, day!);
  return { startsAt: new Date(anchor - DAY_MS * 2), endsAt: new Date(anchor + DAY_MS * 3) };
}

function monthQueryRange(month: string): { readonly startsAt: Date; readonly endsAt: Date } {
  const [year, monthNumber] = month.split("-").map(Number);
  const start = Date.UTC(year!, monthNumber! - 1, 1);
  const end = Date.UTC(year!, monthNumber!, 1);
  return { startsAt: new Date(start - DAY_MS * 2), endsAt: new Date(end + DAY_MS * 2) };
}

function bookability(source: PitchCalendarSource): {
  readonly bookable: boolean;
  readonly unavailableReason: PitchOwnerCalendarMonth["unavailableReason"];
} {
  if (source.resourceArchived) return { bookable: false, unavailableReason: "RESOURCE_ARCHIVED" };
  if (!source.pitchApproved) return { bookable: false, unavailableReason: "PITCH_NOT_APPROVED" };
  if (
    !source.countryCode ||
    !source.timeZone ||
    source.baseRateMinor === null ||
    !source.currency
  ) {
    return { bookable: false, unavailableReason: "SETUP_INCOMPLETE" };
  }
  return { bookable: true, unavailableReason: null };
}

function scheduleForDate(source: PitchCalendarSource, date: string) {
  const weekday = pitchWeekdayForVenueDate(date);
  return weekday ? source.schedules.filter((entry) => entry.weekday === weekday) : [];
}

function intervalsForDate(source: PitchCalendarSource, date: string) {
  if (!source.timeZone) return [];
  const intervals: { startsAt: Date; endsAt: Date }[] = [];
  for (const schedule of scheduleForDate(source, date)) {
    for (
      let startMinute = schedule.startMinute;
      startMinute + source.slotDurationMinutes <= schedule.endMinute;
      startMinute += source.slotDurationMinutes
    ) {
      const interval = expandPitchScheduleInterval({
        venueDate: date,
        startMinute,
        endMinute: startMinute + source.slotDurationMinutes,
        timeZone: source.timeZone,
      });
      if (interval) intervals.push(interval);
    }
  }
  return intervals;
}

function overlaps(left: { startsAt: Date; endsAt: Date }, right: { startsAt: Date; endsAt: Date }) {
  return left.startsAt < right.endsAt && right.startsAt < left.endsAt;
}

function quoteFacts(source: PitchCalendarSource): PitchRentalQuoteFacts | null {
  if (!source.countryCode || !source.timeZone || !source.currency) return null;
  return {
    place: {
      id: source.placeId,
      countryCode: source.countryCode,
      timeZone: source.timeZone,
    },
    resource: {
      id: source.resourceId,
      slotDurationMinutes: source.slotDurationMinutes,
      baseRateMinor: source.baseRateMinor,
      currency: source.currency,
    },
    schedules: source.schedules,
    rateRules: source.rateRules,
  };
}

function quoteInterval(
  source: PitchCalendarSource,
  interval: { readonly startsAt: Date; readonly endsAt: Date },
  conflicts: readonly PitchRentalConflict[],
  now: Date,
) {
  const facts = quoteFacts(source);
  if (!facts) return null;
  return calculatePitchRentalQuote(
    facts,
    {
      startsAt: interval.startsAt.toISOString(),
      durationMinutes: source.slotDurationMinutes,
    },
    conflicts,
    now,
  );
}

function localTimeLabel(date: Date, timeZone: string): string | null {
  const local = pitchVenueDateTimeFromInstant(date, timeZone);
  if (!local) return null;
  const hour = Math.floor(local.minute / 60);
  const minute = local.minute % 60;
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function hourlyRateForInterval(source: PitchCalendarSource, interval: { startsAt: Date }) {
  if (!source.timeZone) return null;
  const local = pitchVenueDateTimeFromInstant(interval.startsAt, source.timeZone);
  const weekday = local && pitchWeekdayForVenueDate(local.date);
  if (!local || !weekday) return null;
  return resolvePitchRate({
    baseRateMinor: source.baseRateMinor,
    rules: source.rateRules,
    weekday,
    localMinute: local.minute,
  });
}

function eventTouchesDate(startsAt: Date, endsAt: Date, date: string, timeZone: string): boolean {
  const start = pitchVenueDateTimeFromInstant(startsAt, timeZone)?.date;
  const end = pitchVenueDateTimeFromInstant(new Date(endsAt.getTime() - 1), timeZone)?.date;
  return Boolean(start && end && start <= date && date <= end);
}

function buildDay(
  source: PitchCalendarSource,
  date: string,
  events: PitchOwnerCalendarSnapshot["events"],
  canBook: boolean,
  now: Date,
): PitchOwnerCalendarDay {
  const timezone = source.timeZone ?? "UTC";
  const schedule = scheduleForDate(source, date);
  const intervals = intervalsForDate(source, date);
  const bookings = events.bookings.filter((item) =>
    eventTouchesDate(item.startsAt, item.endsAt, date, timezone),
  );
  const blocks = events.blocks.filter((item) =>
    eventTouchesDate(item.startsAt, item.endsAt, date, timezone),
  );
  const slots: PitchOwnerCalendarSlot[] = [];
  for (const interval of intervals) {
    if (bookings.some((booking) => overlaps(interval, booking))) continue;
    if (blocks.some((block) => overlaps(interval, block))) continue;
    const common = {
      startsAt: interval.startsAt.toISOString(),
      endsAt: interval.endsAt.toISOString(),
    };
    if (!canBook) {
      slots.push({ status: "UNAVAILABLE", ...common });
      continue;
    }
    const outcome = quoteInterval(source, interval, [], now);
    if (!outcome || outcome.kind !== "QUOTED") {
      slots.push({
        status: outcome?.kind === "TIME_PASSED" ? "ELAPSED" : "UNAVAILABLE",
        ...common,
      });
      continue;
    }
    const hourlyRateMinor = hourlyRateForInterval(source, interval);
    if (hourlyRateMinor === null) {
      slots.push({ status: "UNAVAILABLE", ...common });
      continue;
    }
    slots.push({
      status: "AVAILABLE",
      ...common,
      hourlyRateMinor,
      slotPriceMinor: outcome.quote.amountMinor,
      currency: outcome.quote.currency,
    });
  }
  for (const booking of bookings) {
    const item: PitchOwnerCalendarSlot =
      booking.status === "COMPLETED"
        ? {
            status: "COMPLETED",
            bookingId: booking.id,
            startsAt: booking.startsAt.toISOString(),
            endsAt: booking.endsAt.toISOString(),
            amountMinor: booking.quotedPriceMinor,
            currency: booking.quotedCurrency,
          }
        : booking.quotedPriceMinor === 0
          ? {
              status: "CONFIRMED_FREE",
              bookingId: booking.id,
              startsAt: booking.startsAt.toISOString(),
              endsAt: booking.endsAt.toISOString(),
            }
          : {
              status: "RESERVED",
              bookingId: booking.id,
              startsAt: booking.startsAt.toISOString(),
              endsAt: booking.endsAt.toISOString(),
              amountMinor: booking.quotedPriceMinor,
              currency: booking.quotedCurrency,
              paymentStatus: booking.paymentStatus === "PAID" ? "PAID" : "UNPAID",
            };
    slots.push(item);
  }
  for (const block of blocks) {
    slots.push({
      status: "BLOCKED",
      blockId: block.id,
      startsAt: block.startsAt.toISOString(),
      endsAt: block.endsAt.toISOString(),
      reason: block.reason,
    });
  }
  if (!schedule.length) slots.push({ status: "CLOSED" });
  slots.sort((left, right) => {
    if (!("startsAt" in left)) return 1;
    if (!("startsAt" in right)) return -1;
    return left.startsAt.localeCompare(right.startsAt);
  });
  const state = bookability(source);
  return {
    resourceId: source.resourceId,
    resourceName: source.resourceName,
    date,
    timeZone: source.timeZone,
    bookable: state.bookable,
    unavailableReason: state.unavailableReason,
    slots,
  };
}

function buildPublicDay(
  source: PitchCalendarSource,
  date: string,
  conflicts: PitchPublicCalendarSnapshot["conflicts"],
  now: Date,
): PitchPublicCalendarSchedule {
  const timezone = source.timeZone;
  const schedule = scheduleForDate(source, date);
  const intervals = intervalsForDate(source, date);
  if (!schedule.length) {
    return {
      resourceId: source.resourceId,
      resourceName: source.resourceName,
      date,
      timeZone: timezone,
      slots: [{ status: "CLOSED" }],
    };
  }
  const slots: PitchPublicCalendarSchedule["slots"] = [];
  for (const interval of intervals) {
    if (!timezone) {
      slots.push({ status: "UNAVAILABLE" });
      continue;
    }
    const localStart = localTimeLabel(interval.startsAt, timezone);
    const localEnd = localTimeLabel(interval.endsAt, timezone);
    if (!localStart || !localEnd) {
      slots.push({
        status: "UNAVAILABLE",
        startsAt: interval.startsAt.toISOString(),
        endsAt: interval.endsAt.toISOString(),
        durationMinutes: source.slotDurationMinutes,
      });
      continue;
    }
    const common = {
      startsAt: interval.startsAt.toISOString(),
      endsAt: interval.endsAt.toISOString(),
      localStart,
      localEnd,
      durationMinutes: source.slotDurationMinutes,
    };
    if (!bookability(source).bookable) {
      slots.push({ status: "UNAVAILABLE", ...common });
      continue;
    }
    const booking = conflicts.bookings.find((item) => overlaps(interval, item));
    if (booking) {
      slots.push({ ...common, status: "OCCUPIED" });
      continue;
    }
    const block = conflicts.blocks.find((item) => overlaps(interval, item));
    if (block) {
      slots.push({ ...common, status: "BLOCKED" });
      continue;
    }
    const outcome = quoteInterval(source, interval, [], now);
    if (outcome?.kind === "TIME_PASSED") {
      slots.push({ ...common, status: "ELAPSED" });
      continue;
    }
    if (!outcome || outcome.kind !== "QUOTED") {
      slots.push({ ...common, status: "UNAVAILABLE" });
      continue;
    }
    const hourlyRateMinor = hourlyRateForInterval(source, interval);
    if (hourlyRateMinor === null) {
      slots.push({ ...common, status: "UNAVAILABLE" });
      continue;
    }
    slots.push({
      ...common,
      status: "AVAILABLE",
      hourlyRateMinor,
      slotPriceMinor: outcome.quote.amountMinor,
      currency: outcome.quote.currency,
    });
  }
  if (schedule.length && !timezone && !slots.length) slots.push({ status: "UNAVAILABLE" });
  return {
    resourceId: source.resourceId,
    resourceName: source.resourceName,
    date,
    timeZone: timezone,
    slots,
  };
}

export class PitchCalendarService {
  constructor(
    private readonly repository: PitchCalendarRepository,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async getPublicMonth(
    placeId: string,
    resourceId: string,
    input: unknown,
  ): Promise<PitchPublicCalendarMonth> {
    const { month } = pitchOwnerCalendarMonthQuerySchema.parse(input);
    const now = this.now();
    const dates = datesInMonth(month);
    const { source, conflicts: events } = await this.requirePublicSnapshot(
      placeId,
      resourceId,
      monthQueryRange(month),
    );
    const canBook = bookability(source).bookable;
    const days: PitchPublicCalendarMonth["days"] = dates.map((date) => {
      const schedule = scheduleForDate(source, date);
      const intervals = intervalsForDate(source, date);
      if (!schedule.length) return { date, status: "CLOSED" as const, availableCount: 0 };
      if (!canBook) return { date, status: "UNAVAILABLE" as const, availableCount: 0 };
      let availableCount = 0;
      let bookingCount = 0;
      let blockedCount = 0;
      for (const interval of intervals) {
        if (events.bookings.some((booking) => overlaps(interval, booking))) {
          bookingCount += 1;
        } else if (events.blocks.some((block) => overlaps(interval, block))) {
          blockedCount += 1;
        } else if (quoteInterval(source, interval, [], now)?.kind === "QUOTED") {
          availableCount += 1;
        }
      }
      const status = availableCount
        ? "AVAILABLE"
        : intervals.length > 0 && bookingCount === intervals.length && blockedCount === 0
          ? "FULL"
          : "UNAVAILABLE";
      return { date, status, availableCount };
    });
    return {
      resourceId,
      resourceName: source.resourceName,
      month,
      timeZone: source.timeZone,
      days,
    };
  }

  async getPublicAvailability(
    placeId: string,
    resourceId: string,
    input: unknown,
  ): Promise<PitchPublicAvailability> {
    const { from, days } = pitchPublicAvailabilityQuerySchema.parse(input);
    const now = this.now();
    const lastDate = addDays(from, days - 1);
    if (!validDate(lastDate)) {
      throw new PitchCalendarError(400, "INVALID_PITCH_CALENDAR_DATE", "Calendar range is invalid");
    }
    const { source, conflicts } = await this.requirePublicSnapshot(placeId, resourceId, {
      startsAt: queryRange(from).startsAt,
      // The conservative query padding can exceed Prisma's four-digit timestamp range.
      endsAt: new Date(
        Math.min(queryRange(lastDate).endsAt.getTime(), LAST_FOUR_DIGIT_UTC_INSTANT),
      ),
    });
    const unavailableReason =
      !source.countryCode || !source.timeZone
        ? "MISSING_LOCATION"
        : !source.schedules.length
          ? "MISSING_OPENING_HOURS"
          : !source.schedules.some(
                (window) => window.endMinute - window.startMinute >= source.slotDurationMinutes,
              )
            ? "NO_COMPLETE_SLOT"
            : source.baseRateMinor === null || !source.currency
              ? "MISSING_PRICE"
              : null;
    const dates = Array.from({ length: days }, (_, index) => addDays(from, index));
    return {
      resourceId,
      resourceName: source.resourceName,
      timeZone: source.timeZone,
      slotDurationMinutes: source.slotDurationMinutes,
      bookable: unavailableReason === null,
      unavailableReason,
      days: dates.map((date) => ({
        date,
        slots: buildPublicDay(source, date, conflicts, now).slots.flatMap((slot) => {
          if (slot.status !== "AVAILABLE") return [];
          // Date.toISOString() prefixes any extended year with a sign; the feed contract
          // accepts only four-digit years even if the venue-local date is representable.
          if (/^[+-]/.test(slot.startsAt) || /^[+-]/.test(slot.endsAt)) {
            throw new PitchCalendarError(
              400,
              "INVALID_PITCH_CALENDAR_DATE",
              "Calendar range is invalid",
            );
          }
          return [
            {
              startsAt: slot.startsAt,
              endsAt: slot.endsAt,
              localStart: slot.localStart,
              localEnd: slot.localEnd,
              durationMinutes: slot.durationMinutes,
              hourlyRateMinor: slot.hourlyRateMinor,
              slotPriceMinor: slot.slotPriceMinor,
              currency: slot.currency,
            },
          ];
        }),
      })),
    };
  }

  async getPublicDay(
    placeId: string,
    resourceId: string,
    input: unknown,
  ): Promise<PitchPublicCalendarSchedule> {
    const { date } = pitchOwnerCalendarDayQuerySchema.parse(input);
    if (!validDate(date)) {
      throw new PitchCalendarError(400, "INVALID_PITCH_CALENDAR_DATE", "Calendar date is invalid");
    }
    const now = this.now();
    const { source, conflicts } = await this.requirePublicSnapshot(
      placeId,
      resourceId,
      queryRange(date),
    );
    return buildPublicDay(source, date, conflicts, now);
  }

  async getMonth(
    userId: string,
    placeId: string,
    resourceId: string,
    input: unknown,
  ): Promise<PitchOwnerCalendarMonth> {
    const { month } = pitchOwnerCalendarMonthQuerySchema.parse(input);
    const now = this.now();
    const dates = datesInMonth(month);
    const { source, events } = await this.requireOwnerSnapshot(
      userId,
      placeId,
      resourceId,
      monthQueryRange(month),
    );
    const state = bookability(source);
    const days = dates.map((date) => {
      let availableCount = 0;
      let reservedCount = 0;
      let reservedUnpaidCount = 0;
      let reservedPaidCount = 0;
      let confirmedFreeCount = 0;
      let completedCount = 0;
      let blockedCount = 0;
      for (const interval of intervalsForDate(source, date)) {
        const booking = events.bookings.find((item) => overlaps(interval, item));
        if (booking) {
          if (booking.status === "COMPLETED") completedCount += 1;
          else if (booking.quotedPriceMinor === 0) confirmedFreeCount += 1;
          else {
            reservedCount += 1;
            if (booking.paymentStatus === "PAID") reservedPaidCount += 1;
            else reservedUnpaidCount += 1;
          }
          continue;
        }
        if (events.blocks.some((block) => overlaps(interval, block))) {
          blockedCount += 1;
        } else if (state.bookable && quoteInterval(source, interval, [], now)?.kind === "QUOTED") {
          availableCount += 1;
        }
      }
      return {
        date,
        availableCount,
        reservedCount,
        reservedUnpaidCount,
        reservedPaidCount,
        confirmedFreeCount,
        completedCount,
        blockedCount,
        closed: scheduleForDate(source, date).length === 0,
      };
    });
    return {
      resourceId,
      resourceName: source.resourceName,
      month,
      timeZone: source.timeZone,
      bookable: state.bookable,
      unavailableReason: state.unavailableReason,
      days,
    };
  }

  async getDay(
    userId: string,
    placeId: string,
    resourceId: string,
    input: unknown,
  ): Promise<PitchOwnerCalendarDay> {
    const { date } = pitchOwnerCalendarDayQuerySchema.parse(input);
    if (!validDate(date)) {
      throw new PitchCalendarError(400, "INVALID_PITCH_CALENDAR_DATE", "Calendar date is invalid");
    }
    const now = this.now();
    const { source, events } = await this.requireOwnerSnapshot(
      userId,
      placeId,
      resourceId,
      queryRange(date),
    );
    return buildDay(source, date, events, bookability(source).bookable, now);
  }

  private async requirePublicSnapshot(
    placeId: string,
    resourceId: string,
    range: PitchCalendarRange,
  ) {
    const snapshot = await this.repository.readPublicCalendar(placeId, resourceId, range);
    if (!snapshot) {
      throw new PitchCalendarError(404, "PITCH_CALENDAR_NOT_FOUND", "Pitch calendar was not found");
    }
    return snapshot;
  }

  private async requireOwnerSnapshot(
    userId: string,
    placeId: string,
    resourceId: string,
    range: PitchCalendarRange,
  ) {
    const snapshot = await this.repository.readOwnerCalendar(userId, placeId, resourceId, range);
    if (!snapshot) {
      throw new PitchCalendarError(
        404,
        "PITCH_CALENDAR_NOT_FOUND",
        "Owner Pitch calendar was not found",
      );
    }
    return snapshot;
  }
}
