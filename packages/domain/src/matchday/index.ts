/**
 * Canonical matchday timing shared by every HOOMA game surface (Play Events and Team games):
 * when check-in opens and when the temporary pre-match chat opens and closes.
 */
export const MATCHDAY_CHAT_OPEN_BEFORE_MS = 6 * 60 * 60 * 1000;
export const MATCHDAY_CHAT_CLOSE_AFTER_MS = 6 * 60 * 60 * 1000;
export const MATCHDAY_CHECK_IN_OPEN_BEFORE_MS = 60 * 60 * 1000;

/** Match conversation limit, counted in graphemes by Global Whistle and used by composers. */
export const MATCH_WHISTLE_MAX_GRAPHEMES = 1200;

export function matchdayChatWindow(
  startsAt: Date,
  endsAt: Date | null,
): { opensAt: Date; closesAt: Date } {
  return {
    opensAt: new Date(startsAt.getTime() - MATCHDAY_CHAT_OPEN_BEFORE_MS),
    closesAt: new Date((endsAt ?? startsAt).getTime() + MATCHDAY_CHAT_CLOSE_AFTER_MS),
  };
}

export function matchdayCheckInOpensAt(startsAt: Date): Date {
  return new Date(startsAt.getTime() - MATCHDAY_CHECK_IN_OPEN_BEFORE_MS);
}
