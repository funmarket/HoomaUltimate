/** Server-clock calendar boundaries in the device's IANA zone. No device clock is accepted. */
export function canonicalTimeZone(value: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
}

function localDateKey(at: number, formatter: Intl.DateTimeFormat): string {
  const parts = formatter.formatToParts(at);
  const part = (type: string) => parts.find((value) => value.type === type)!.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}

/** First instant of the next local calendar date, including DST midnight gaps/overlaps. */
export function nextLocalMidnight(now: Date, timeZone: string): Date {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const start = now.getTime();
  const today = localDateKey(start, formatter);
  let low = start;
  let high = start + 48 * 60 * 60 * 1000;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (localDateKey(middle, formatter) === today) low = middle;
    else high = middle;
  }
  return new Date(high);
}
