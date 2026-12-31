import type { PublicEvent } from "@hooma/contracts/events";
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
  const pitchBookingId = watchMode ? "" : (searchParams.get("bookingId") ?? "");
  const isPlayAgain = !watchMode && !pitchBookingId && searchParams.get("playAgain") === "1";
  return {
    pitchBookingId,
    isPlayAgain,
    communityId: text("communityId"),
    title: text("title"),
    description: text("description"),
    capacity: text("capacity"),
    format: text("format"),
    pitchType: text("pitchType"),
    pitchSurface: text("pitchSurface"),
    skillLevel: text("skillLevel"),
    visibility: text("visibility"),
    placeId: watchMode ? "" : (searchParams.get("placeId") ?? ""),
    startsAt: watchMode || isPlayAgain ? "" : datetimeLocalValue(searchParams.get("startsAt")),
    endsAt: watchMode || isPlayAgain ? "" : datetimeLocalValue(searchParams.get("endsAt")),
    timeZone: validEventTimeZone(
      watchMode || isPlayAgain ? null : searchParams.get("timezone"),
      deviceTimeZone,
    ),
  };
}

type Replayable = Pick<PublicEvent, "type" | "status" | "startsAt">;

export function canReplayPlayMatch(game: Replayable, now = Date.now()): boolean {
  return (
    game.type === "PLAY" &&
    (game.status === "PUBLISHED" || game.status === "COMPLETED") &&
    Date.parse(game.startsAt) < now
  );
}

/** A replay link carries only the reference. The organizer's manage read authorizes the draft. */
export function playAgainHref(eventId: string): string {
  return `/events/new?${new URLSearchParams({ type: "PLAY", replayFrom: eventId }).toString()}`;
}

export function playEventPrefillFromMatch(game: PublicEvent, timeZone = deviceTimezone()) {
  const play = game.playDetails;
  return {
    ...playEventPrefillFromSearch(new URLSearchParams({ playAgain: "1" }), false, timeZone),
    communityId: game.communityId ?? "",
    placeId: game.placeId ?? "",
    manualVenue:
      !game.placeId && (game.venueName || game.address)
        ? {
            name: game.venueName ?? "",
            address: game.address ?? "",
            pin: game.venuePin ?? null,
            city: game.playDetails?.venueCity ?? null,
            countryCode: game.playDetails?.venueCountryCode ?? null,
          }
        : undefined,
    title: game.title,
    description: game.description ?? "",
    capacity: game.capacity == null ? "" : String(game.capacity),
    format: play?.format ?? "",
    pitchType: play?.pitchType ?? "",
    pitchSurface: play?.pitchSurface ?? "",
    skillLevel: play?.skillLevel ?? "",
    visibility: play?.visibility ?? "",
    displayFrequency: play?.displayFrequency ?? "CURRENT",
    reconfirmationEnabled: play?.reconfirmationEnabled ?? false,
    pitchContribution: play?.pitchContribution ?? null,
  };
}
