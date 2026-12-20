import {
  MATCHDAY_CHAT_CLOSE_AFTER_MS,
  MATCHDAY_CHAT_OPEN_BEFORE_MS,
  MATCHDAY_CHECK_IN_OPEN_BEFORE_MS,
  matchdayChatWindow,
  matchdayCheckInOpensAt,
} from "@hooma/domain/matchday";

// Event timing is the shared matchday timing; Team games read the same source.
export const EVENT_CHAT_OPEN_BEFORE_MS = MATCHDAY_CHAT_OPEN_BEFORE_MS;
export const EVENT_CHAT_CLOSE_AFTER_MS = MATCHDAY_CHAT_CLOSE_AFTER_MS;
export const EVENT_CHECK_IN_OPEN_BEFORE_MS = MATCHDAY_CHECK_IN_OPEN_BEFORE_MS;
export const eventChatWindow = matchdayChatWindow;
export const eventCheckInOpensAt = matchdayCheckInOpensAt;

/** Organisers may record a no-show for 24 hours after the game ends (start when no end is set). */
export const EVENT_NO_SHOW_WINDOW_MS = 24 * 60 * 60 * 1000;

export function eventNoShowWindow(
  startsAt: Date,
  endsAt: Date | null,
): { opensAt: Date; closesAt: Date } {
  const opensAt = endsAt ?? startsAt;
  return { opensAt, closesAt: new Date(opensAt.getTime() + EVENT_NO_SHOW_WINDOW_MS) };
}

/** Play organizers can record presence during check-in and the existing result reporting window. */
export function playAttendanceWindow(startsAt: Date, endsAt: Date | null) {
  return {
    opensAt: eventCheckInOpensAt(startsAt),
    closesAt: eventNoShowWindow(startsAt, endsAt).closesAt,
  };
}

// The reconfirmation window is shared with the Worker's reminder, so its one definition lives in the domain package.
export { EVENT_RECONFIRM_OPENS_BEFORE_MS, eventReconfirmOpensAt } from "@hooma/domain/events";

export function assertFreeEvent(entryFeeMinor: number | bigint): void {
  if (BigInt(entryFeeMinor) > 0n) {
    throw new Error("EVENT_PAYMENTS_NOT_ENABLED");
  }
}
