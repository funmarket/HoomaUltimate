import { EVENT_NO_SHOW_WINDOW_MS } from "@hooma/domain/events";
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
export { EVENT_NO_SHOW_WINDOW_MS };

export function eventNoShowWindow(
  startsAt: Date,
  endsAt: Date | null,
): { opensAt: Date; closesAt: Date } {
  const opensAt = endsAt ?? startsAt;
  return { opensAt, closesAt: new Date(opensAt.getTime() + EVENT_NO_SHOW_WINDOW_MS) };
}

/**
 * An organiser records who came from the moment check-in would open until the no-show window closes.
 * The no-show window itself still starts when the game ends.
 */
export function eventAttendanceWindow(
  startsAt: Date,
  endsAt: Date | null,
): { opensAt: Date; closesAt: Date } {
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
