import type { PitchWeekday } from "@hooma/contracts/pitch";

const WEEKDAYS: readonly PitchWeekday[] = [
  "SUNDAY",
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
];

type LocalDateTime = {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly minute: number;
};

// Intl formatter construction is expensive for dense one-minute schedules. Retain only
// the last formatter (no schedule, availability, quote or user data is cached).
let lastFormatter: { timeZone: string; formatter: Intl.DateTimeFormat } | undefined;
function venueFormatter(timeZone: string): Intl.DateTimeFormat {
  if (lastFormatter?.timeZone === timeZone) return lastFormatter.formatter;
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  lastFormatter = { timeZone, formatter };
  return formatter;
}

function localParts(instant: number, timeZone: string): LocalDateTime {
  const parts = venueFormatter(timeZone).formatToParts(new Date(instant));
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  return {
    year: value("year"),
    month: value("month"),
    day: value("day"),
    minute: value("hour") * 60 + value("minute"),
  };
}

export function pitchVenueDateTimeFromInstant(
  instant: Date,
  timeZone: string,
): { readonly date: string; readonly minute: number } | null {
  if (!Number.isFinite(instant.getTime())) return null;
  try {
    const local = localParts(instant.getTime(), timeZone);
    return {
      date: `${local.year.toString().padStart(4, "0")}-${local.month.toString().padStart(2, "0")}-${local.day.toString().padStart(2, "0")}`,
      minute: local.minute,
    };
  } catch {
    return null;
  }
}

function nextLocalDate(date: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [, year, month, day] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return null;
  }
  parsed.setUTCDate(parsed.getUTCDate() + 1);
  return `${parsed.getUTCFullYear().toString().padStart(4, "0")}-${(parsed.getUTCMonth() + 1).toString().padStart(2, "0")}-${parsed.getUTCDate().toString().padStart(2, "0")}`;
}

function parseLocalDateTime(date: string, minute: number): LocalDateTime | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match || !Number.isInteger(minute) || minute < 0 || minute > 1440) return null;
  const dateToUse = minute === 1440 ? nextLocalDate(date) : date;
  if (!dateToUse) return null;
  const nextMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateToUse);
  if (!nextMatch) return null;
  const [, year, month, day] = nextMatch;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return null;
  }
  return {
    year: Number(year),
    month: Number(month),
    day: Number(day),
    minute: minute === 1440 ? 0 : minute,
  };
}

function sameLocalTime(a: LocalDateTime, b: LocalDateTime): boolean {
  return a.year === b.year && a.month === b.month && a.day === b.day && a.minute === b.minute;
}

/**
 * Resolve venue-local wall time using explicit Pitch policy: repeated fall-back times select
 * the earlier occurrence for starts and later occurrence for ends; nonexistent spring-forward
 * times return null, so that day's occurrence is not silently shifted.
 */
function resolveLocalMinute(
  date: string,
  minute: number,
  timeZone: string,
  edge: "start" | "end",
): Date | null {
  let target: LocalDateTime | null;
  try {
    target = parseLocalDateTime(date, minute);
    if (!target) return null;
    venueFormatter(timeZone);
  } catch {
    return null;
  }

  const wallTime = Date.UTC(
    target.year,
    target.month - 1,
    target.day,
    Math.floor(target.minute / 60),
    target.minute % 60,
  );
  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = wallTime + hours * 60 * 60 * 1000;
    const local = localParts(sample, timeZone);
    const localAsUtc = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      Math.floor(local.minute / 60),
      local.minute % 60,
    );
    offsets.add(localAsUtc - sample);
  }
  const candidates = [...offsets]
    .map((offset) => wallTime - offset)
    .filter((candidate) => sameLocalTime(localParts(candidate, timeZone), target))
    .sort((left, right) => left - right);
  if (!candidates.length) return null;
  return new Date(edge === "start" ? candidates[0]! : candidates[candidates.length - 1]!);
}

export function pitchWeekdayForVenueDate(date: string): PitchWeekday | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!match) return null;
  const [, year, month, day] = match;
  const parsed = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    parsed.getUTCFullYear() !== Number(year) ||
    parsed.getUTCMonth() + 1 !== Number(month) ||
    parsed.getUTCDate() !== Number(day)
  ) {
    return null;
  }
  return WEEKDAYS[parsed.getUTCDay()] ?? null;
}

export function expandPitchScheduleInterval(input: {
  readonly venueDate: string;
  readonly startMinute: number;
  readonly endMinute: number;
  readonly timeZone: string;
}): { readonly startsAt: Date; readonly endsAt: Date } | null {
  if (
    !Number.isInteger(input.startMinute) ||
    !Number.isInteger(input.endMinute) ||
    input.startMinute < 0 ||
    input.startMinute > 1439 ||
    input.endMinute < 1 ||
    input.endMinute > 1440 ||
    input.endMinute <= input.startMinute
  ) {
    return null;
  }
  const startsAt = resolveLocalMinute(input.venueDate, input.startMinute, input.timeZone, "start");
  const endsAt = resolveLocalMinute(input.venueDate, input.endMinute, input.timeZone, "end");
  if (!startsAt || !endsAt || endsAt <= startsAt) return null;
  return { startsAt, endsAt };
}

export function pitchIntervalsOverlap(
  leftStartsAt: Date,
  leftEndsAt: Date,
  rightStartsAt: Date,
  rightEndsAt: Date,
): boolean {
  return leftStartsAt < rightEndsAt && rightStartsAt < leftEndsAt;
}
