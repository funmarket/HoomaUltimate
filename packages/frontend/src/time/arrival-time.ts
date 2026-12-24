/**
 * An arrival: the clock time, with the date added only when the arrival is not on the current local
 * day. The time zone is always the device's own. `locale` only changes how the text is written and
 * defaults to `undefined` (the device locale, as in the other frontend date displays); it never
 * selects a zone or a place.
 */
export function formatArrival(
  arrival: Date,
  now: Date = new Date(),
  locale: Intl.LocalesArgument = undefined,
): string {
  const time = { hour: "numeric", minute: "2-digit" } as const;
  return arrival.toDateString() === now.toDateString()
    ? arrival.toLocaleTimeString(locale, time)
    : arrival.toLocaleString(locale, {
        weekday: "short",
        day: "numeric",
        month: "short",
        ...time,
      });
}
