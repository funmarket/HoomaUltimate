export interface EventOccurrence {
  readonly startsAt: Date;
  readonly endsAt: Date | null;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

function offsetMilliseconds(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    calendar: "gregory",
    numberingSystem: "latn",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const value = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);
  const asUtc = Date.UTC(
    value("year"),
    value("month") - 1,
    value("day"),
    value("hour"),
    value("minute"),
    value("second"),
  );
  return asUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** The same local wall-clock moment `weeks` weeks later in the game's time zone (survives DST). */
function sameLocalTimeWeeksLater(instant: Date, weeks: number, timeZone: string): Date {
  const naive = new Date(instant.getTime() + weeks * WEEK_MS);
  const shift = offsetMilliseconds(instant, timeZone) - offsetMilliseconds(naive, timeZone);
  return new Date(naive.getTime() + shift);
}

/** The follow-up weekly occurrences of a game (1..repeatWeeks weeks later), same local start time. */
export function weeklyOccurrences(
  startsAt: Date,
  endsAt: Date | null,
  timeZone: string,
  repeatWeeks: number,
): EventOccurrence[] {
  return Array.from({ length: repeatWeeks }, (_, index) => {
    const start = sameLocalTimeWeeksLater(startsAt, index + 1, timeZone);
    return {
      startsAt: start,
      endsAt: endsAt ? new Date(start.getTime() + (endsAt.getTime() - startsAt.getTime())) : null,
    };
  });
}
