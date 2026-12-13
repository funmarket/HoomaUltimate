/**
 * Domain-neutral conversion between a stored instant and the wall clock of a named IANA zone.
 * The zone is always supplied by the owning domain (a venue, a tournament); it is never guessed here.
 */

export function zonedClockInput(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timeZone,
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

export type ZonedInputResult =
  | { readonly kind: "OK"; readonly iso: string }
  | { readonly kind: "INVALID" | "NONEXISTENT" | "AMBIGUOUS" };

/** Convert a zone-local datetime input to an unambiguous instant. */
export function zonedInputToInstant(value: string, timeZone: string): ZonedInputResult {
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

  const zone = timeZone;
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

/** An `<input type="datetime-local">` value for an instant as the given zone's wall clock. */
export function instantToZonedInput(iso: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
  return `${parts}T${zonedClockInput(iso, timeZone)}`;
}
