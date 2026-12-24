type RebookSource = {
  readonly placeId: string;
  readonly resourceId: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly timeZone: string | null;
};

function venueParts(instant: string, timeZone: string): Record<string, string> {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date(instant));
  return Object.fromEntries(parts.map(({ type, value }) => [type, value]));
}

function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, month! - 1, day! + days));
  return [shifted.getUTCFullYear(), shifted.getUTCMonth() + 1, shifted.getUTCDate()]
    .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, "0"))
    .join("-");
}

export function createPitchRebookSearchUrl(booking: RebookSource, now = new Date()): string {
  const timeZone = booking.timeZone ?? "UTC";
  const previousStart = venueParts(booking.startsAt, timeZone);
  const previousEnd = venueParts(booking.endsAt, timeZone);
  const nowDate = venueParts(now.toISOString(), timeZone);
  const localStartDate = `${previousStart.year}-${previousStart.month}-${previousStart.day}`;
  const today = `${nowDate.year}-${nowDate.month}-${nowDate.day}`;
  let rebookDate = localStartDate;
  while (rebookDate <= today) rebookDate = addDays(rebookDate, 7);

  const params = new URLSearchParams({
    placeId: booking.placeId,
    date: rebookDate,
    rebookResourceId: booking.resourceId,
    rebookPreferredStart: `${previousStart.hour}:${previousStart.minute}`,
  });
  const startMinute = Number(previousStart.hour) * 60 + Number(previousStart.minute);
  const endMinute = Number(previousEnd.hour) * 60 + Number(previousEnd.minute);
  const endDate = `${previousEnd.year}-${previousEnd.month}-${previousEnd.day}`;
  if (endDate === localStartDate && endMinute > startMinute) {
    params.set("fromTime", `${previousStart.hour}:${previousStart.minute}`);
    params.set("toTime", `${previousEnd.hour}:${previousEnd.minute}`);
  }
  return `/pitch?${params.toString()}`;
}

export function pitchBookingDetailPath(bookingId: string): string {
  return `/pitch/bookings/${encodeURIComponent(bookingId)}`;
}

/**
 * Router state set only when this visit created the reservation. It is display-only: it never
 * grants access or supplies booking data (the authorized detail read stays authoritative), and
 * it is honoured only for the booking it names.
 */
export function pitchBookedNavigationState(bookingId: string) {
  return { pitchBooked: true, bookingId } as const;
}

export function isPitchBookedNavigationState(state: unknown, bookingId: string): boolean {
  return (
    typeof state === "object" &&
    state !== null &&
    (state as { readonly pitchBooked?: unknown }).pitchBooked === true &&
    (state as { readonly bookingId?: unknown }).bookingId === bookingId
  );
}

/** The recipient-facing link for a share token; it never contains the booking id. */
export function createPitchSharedBookingUrl(token: string, origin: string): string {
  return new URL(`/pitch/shared/${encodeURIComponent(token)}`, origin).toString();
}

export function createPitchPlayContextUrl(booking: {
  readonly bookingId: string;
  readonly placeId: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly timeZone: string | null;
}): string {
  const params = new URLSearchParams({
    type: "PLAY",
    bookingId: booking.bookingId,
    placeId: booking.placeId,
    startsAt: booking.startsAt,
    endsAt: booking.endsAt,
    timezone: booking.timeZone ?? "UTC",
  });
  return `/events/new?${params.toString()}`;
}
