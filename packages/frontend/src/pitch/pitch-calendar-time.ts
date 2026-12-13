import {
  zonedClockInput,
  zonedInputToInstant,
  type ZonedInputResult,
} from "../time/zoned-wall-time";

export function pitchCalendarDateKey(instant: Date, timeZone: string | null): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timeZone ?? "UTC",
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(instant);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function pitchCalendarToday(timeZone: string | null): string {
  return pitchCalendarDateKey(new Date(), timeZone);
}

export function pitchCalendarMonth(date: string): string {
  return date.slice(0, 7);
}

export function shiftPitchCalendarMonth(month: string, amount: number): string {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, monthNumber! - 1 + amount, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function pitchCalendarMonthLabel(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(
    new Date(Date.UTC(year!, monthNumber! - 1, 15, 12)),
  );
}

export function pitchCalendarMonthCells(month: string): Array<string | null> {
  const [year, monthNumber] = month.split("-").map(Number);
  const yearNumber = year!;
  const monthIndex = monthNumber! - 1;
  const days = new Date(Date.UTC(yearNumber, monthIndex + 1, 0)).getUTCDate();
  const leading = new Date(Date.UTC(yearNumber, monthIndex, 1)).getUTCDay();
  const cells: Array<string | null> = Array.from({ length: leading }, () => null);
  for (let day = 1; day <= days; day += 1) {
    cells.push(
      `${yearNumber}-${String(monthNumber).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
    );
  }
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

export function formatPitchCalendarTime(iso: string, timeZone: string | null): string {
  return new Intl.DateTimeFormat(undefined, {
    timeZone: timeZone ?? "UTC",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
}

export type PitchVenueDateTimeResult = ZonedInputResult;

export function pitchCalendarClockInput(iso: string, timeZone: string | null): string {
  return zonedClockInput(iso, timeZone ?? "UTC");
}

/** Convert a venue-local datetime input to an unambiguous instant. */
export function pitchVenueLocalDateTimeToIso(
  value: string,
  timeZone: string | null,
): PitchVenueDateTimeResult {
  return zonedInputToInstant(value, timeZone ?? "UTC");
}

export function pitchCalendarDateLabel(date: string): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00.000Z`));
}

/** Calendar-date arithmetic on a venue-local YYYY-MM-DD key; independent of any device zone. */
export function shiftPitchCalendarDate(date: string, days: number): string {
  const shifted = new Date(`${date}T12:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}
