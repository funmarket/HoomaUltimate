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

export function pitchCalendarClockInput(iso: string, timeZone: string | null): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone ?? "UTC",
    calendar: "gregory",
    numberingSystem: "latn",
    hourCycle: "h23",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(new Date(iso));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "00";
  return `${part("hour")}:${part("minute")}`;
}

export type PitchVenueDateTimeResult =
  | { readonly kind: "OK"; readonly iso: string }
  | { readonly kind: "INVALID" | "NONEXISTENT" | "AMBIGUOUS" };

/** Convert a venue-local datetime input to an unambiguous instant. */
export function pitchVenueLocalDateTimeToIso(
  value: string,
  timeZone: string | null,
): PitchVenueDateTimeResult {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return { kind: "INVALID" };
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const parts = [yearText, monthText, dayText, hourText, minuteText].map(Number);
  const [year, month, day, hour, minute] = parts;
  const localAsUtc = new Date(Date.UTC(year!, month! - 1, day!, hour!, minute!));
  if (
    localAsUtc.getUTCFullYear() !== year ||
    localAsUtc.getUTCMonth() !== month! - 1 ||
    localAsUtc.getUTCDate() !== day ||
    hour! > 23 ||
    minute! > 59
  ) {
    return { kind: "INVALID" };
  }

  const zone = timeZone ?? "UTC";
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      calendar: "gregory",
      numberingSystem: "latn",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return { kind: "INVALID" };
  }

  const localPartsAt = (instant: Date) => {
    const formatted = formatter.formatToParts(instant);
    const part = (type: Intl.DateTimeFormatPartTypes) =>
      Number(formatted.find((item) => item.type === type)?.value);
    return [part("year"), part("month"), part("day"), part("hour"), part("minute")];
  };
  const target = [year!, month!, day!, hour!, minute!];
  const offsets = new Set<number>();
  for (let hours = -36; hours <= 36; hours += 6) {
    const sample = new Date(localAsUtc.getTime() + hours * 60 * 60 * 1000);
    const [localYear, localMonth, localDay, localHour, localMinute] = localPartsAt(sample);
    const representedAsUtc = Date.UTC(
      localYear!,
      localMonth! - 1,
      localDay!,
      localHour!,
      localMinute!,
    );
    offsets.add(representedAsUtc - sample.getTime());
  }

  const matches = [...offsets]
    .map((offset) => new Date(localAsUtc.getTime() - offset))
    .filter((candidate) => localPartsAt(candidate).every((part, index) => part === target[index]));
  if (matches.length === 0) return { kind: "NONEXISTENT" };
  if (matches.length > 1) return { kind: "AMBIGUOUS" };
  return { kind: "OK", iso: matches[0]!.toISOString() };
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
