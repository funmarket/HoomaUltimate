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

/** Reconfirmation (when the organiser enabled it) opens 24 hours before kickoff. */
export const EVENT_RECONFIRM_OPENS_BEFORE_MS = 24 * 60 * 60 * 1000;

export function eventReconfirmOpensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - EVENT_RECONFIRM_OPENS_BEFORE_MS);
}

export function assertFreeEvent(entryFeeMinor: number | bigint): void {
  if (BigInt(entryFeeMinor) > 0n) {
    throw new Error("EVENT_PAYMENTS_NOT_ENABLED");
  }
}
