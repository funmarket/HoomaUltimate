import { isIanaTimeZone } from "@hooma/contracts/time/iana-time-zone";
import { deviceTimezone } from "../time/device-timezone";
import { zonedInputToInstant, type ZonedInputResult } from "../time/zoned-wall-time";

export function resolvePlayScheduleTime(
  value: string,
  deviceZone: string,
  prefilledValue: string,
  originalInstant: string | null,
): ZonedInputResult {
  // Preserve the handoff instant when its wall clock is left alone, even if that clock repeats.
  if (value && value === prefilledValue && originalInstant) {
    const original = new Date(originalInstant);
    if (Number.isFinite(original.getTime())) return { kind: "OK", iso: original.toISOString() };
  }
  return zonedInputToInstant(value, deviceZone);
}

function datetimeLocalValue(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function validEventTimeZone(value: string | null, fallback: string): string {
  // An invalid URL parameter is ignored in favour of the ordinary device-timezone behavior.
  if (value && isIanaTimeZone(value)) return value;
  return fallback;
}

export function playEventPrefillFromSearch(
  searchParams: URLSearchParams,
  watchMode: boolean,
  deviceTimeZone = deviceTimezone(),
) {
  const text = (key: string) => (watchMode ? "" : (searchParams.get(key) ?? ""));
  return {
    pitchBookingId: watchMode ? "" : (searchParams.get("bookingId") ?? ""),
    communityId: text("communityId"),
    title: text("title"),
    description: text("description"),
    capacity: text("capacity"),
    format: text("format"),
    pitchType: text("pitchType"),
    skillLevel: text("skillLevel"),
    visibility: text("visibility"),
    placeId: watchMode ? "" : (searchParams.get("placeId") ?? ""),
    startsAt: watchMode ? "" : datetimeLocalValue(searchParams.get("startsAt")),
    endsAt: watchMode ? "" : datetimeLocalValue(searchParams.get("endsAt")),
    timeZone: validEventTimeZone(watchMode ? null : searchParams.get("timezone"), deviceTimeZone),
  };
}

const PLAY_AGAIN_SHIFT_MS = 7 * 24 * 60 * 60 * 1000;

type PlayAgainSource = {
  communityId: string | null;
  placeId: string | null;
  title: string;
  description: string | null;
  startsAt: string;
  endsAt: string | null;
  timezone: string;
  capacity: number | null;
  playDetails: {
    pitchType: string;
    skillLevel: string;
    format: string;
    visibility: string;
  } | null;
};

/** "Play again": the same game one week later; the organiser still reviews and publishes it. */
export function playAgainHref(game: PlayAgainSource): string {
  const params = new URLSearchParams({ type: "PLAY", title: game.title, timezone: game.timezone });
  const shifted = (value: string) => new Date(new Date(value).getTime() + PLAY_AGAIN_SHIFT_MS);
  params.set("startsAt", shifted(game.startsAt).toISOString());
  if (game.endsAt) params.set("endsAt", shifted(game.endsAt).toISOString());
  const optional: Record<string, string | number | null | undefined> = {
    communityId: game.communityId,
    placeId: game.placeId,
    description: game.description,
    capacity: game.capacity,
    pitchType: game.playDetails?.pitchType,
    skillLevel: game.playDetails?.skillLevel,
    format: game.playDetails?.format,
    visibility: game.playDetails?.visibility,
  };
  for (const [key, value] of Object.entries(optional))
    if (value !== null && value !== undefined && value !== "") params.set(key, String(value));
  return `/events/new?${params.toString()}`;
}

export function resolvePlayRecurrenceZone(
  deviceZone: string,
  sourceZone: string | null,
  repeatWeeks: number,
  startWasPreserved: boolean,
): string {
  // An unchanged replay keeps its source clock for weekly repeats, not for the form display.
  return repeatWeeks > 0 && startWasPreserved
    ? validEventTimeZone(sourceZone, deviceZone)
    : deviceZone;
}
