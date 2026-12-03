import {
  pitchOwnerCalendarDayQuerySchema,
  pitchOwnerCalendarMonthQuerySchema,
  type PitchOwnerCalendarDay,
  type PitchOwnerCalendarMonth,
  type PitchOwnerCalendarSlot,
  type PitchPublicCalendarMonth,
} from "@hooma/contracts/pitch";
import type { PitchCalendarRepository, PitchCalendarSource } from "./pitch-calendar.repository.js";
import { PitchCalendarError } from "./pitch-calendar.error.js";
import {
  expandPitchScheduleInterval,
  pitchVenueDateTimeFromInstant,
  pitchWeekdayForVenueDate,
} from "@hooma/domain/pitch";

const DAY_MS = 24 * 60 * 60 * 1000;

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
  if (!source.timeZone || source.baseRateMinor === null || !source.currency) {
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

function eventTouchesDate(startsAt: Date, endsAt: Date, date: string, timeZone: string): boolean {
  const start = pitchVenueDateTimeFromInstant(startsAt, timeZone)?.date;
  const end = pitchVenueDateTimeFromInstant(new Date(endsAt.getTime() - 1), timeZone)?.date;
  return Boolean(start && end && start <= date && date <= end);
}

function buildDay(
  source: PitchCalendarSource,
  date: string,
  events: Awaited<ReturnType<PitchCalendarRepository["listCalendarEvents"]>>,
  canBook: boolean,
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
  const slots: PitchOwnerCalendarSlot[] = intervals.flatMap((interval) => {
    if (!canBook) return [];
    if (bookings.some((booking) => overlaps(interval, booking))) return [];
    if (blocks.some((block) => overlaps(interval, block))) return [];
    return [
      {
        status: "AVAILABLE",
        startsAt: interval.startsAt.toISOString(),
        endsAt: interval.endsAt.toISOString(),
      },
    ];
  });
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

export class PitchCalendarService {
  constructor(private readonly repository: PitchCalendarRepository) {}

  async getPublicMonth(
    placeId: string,
    resourceId: string,
    input: unknown,
  ): Promise<PitchPublicCalendarMonth> {
    const { month } = pitchOwnerCalendarMonthQuerySchema.parse(input);
    const source = await this.repository.findPublicCalendarSource(placeId, resourceId);
    if (!source) {
      throw new PitchCalendarError(404, "PITCH_CALENDAR_NOT_FOUND", "Pitch calendar was not found");
    }
    const dates = datesInMonth(month);
    const range = monthQueryRange(month);
    const events = await this.repository.listPublicCalendarConflicts(
      resourceId,
      range.startsAt,
      range.endsAt,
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
        } else {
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

  async getMonth(
    userId: string,
    placeId: string,
    resourceId: string,
    input: unknown,
  ): Promise<PitchOwnerCalendarMonth> {
    const { month } = pitchOwnerCalendarMonthQuerySchema.parse(input);
    const source = await this.requireSource(userId, placeId, resourceId);
    const dates = datesInMonth(month);
    const range = monthQueryRange(month);
    const events = await this.repository.listCalendarEvents(
      resourceId,
      range.startsAt,
      range.endsAt,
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
        } else if (state.bookable) {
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
    const source = await this.requireSource(userId, placeId, resourceId);
    const range = queryRange(date);
    const events = await this.repository.listCalendarEvents(
      resourceId,
      range.startsAt,
      range.endsAt,
    );
    return buildDay(source, date, events, bookability(source).bookable);
  }

  private async requireSource(userId: string, placeId: string, resourceId: string) {
    const source = await this.repository.findOwnerCalendarSource(userId, placeId, resourceId);
    if (!source) {
      throw new PitchCalendarError(
        404,
        "PITCH_CALENDAR_NOT_FOUND",
        "Owner Pitch calendar was not found",
      );
    }
    return source;
  }
}
