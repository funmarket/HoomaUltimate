function datetimeLocalValue(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function validEventTimeZone(value: string | null, fallback: string): string {
  if (value) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: value });
      return value;
    } catch {
      // Ignore invalid URL parameters and keep the ordinary device-timezone behavior.
    }
  }
  return fallback || "Africa/Tunis";
}

export function playEventPrefillFromSearch(
  searchParams: URLSearchParams,
  watchMode: boolean,
  deviceTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "Africa/Tunis",
) {
  return {
    pitchBookingId: watchMode ? "" : (searchParams.get("bookingId") ?? ""),
    placeId: watchMode ? "" : (searchParams.get("placeId") ?? ""),
    startsAt: watchMode ? "" : datetimeLocalValue(searchParams.get("startsAt")),
    endsAt: watchMode ? "" : datetimeLocalValue(searchParams.get("endsAt")),
    timeZone: validEventTimeZone(watchMode ? null : searchParams.get("timezone"), deviceTimeZone),
  };
}
