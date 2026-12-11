/**
 * An arrival in the device's own zone and locale (the locale argument stays `undefined`, as in the
 * other frontend date displays): the clock time, with the date added only when the arrival is not on
 * the current local day.
 */
export function formatArrival(arrival: Date, now: Date = new Date()): string {
  const time = { hour: "numeric", minute: "2-digit" } as const;
  return arrival.toDateString() === now.toDateString()
    ? arrival.toLocaleTimeString(undefined, time)
    : arrival.toLocaleString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        ...time,
      });
}
