import { currentInterfaceLanguage, translate, type TranslateOptions } from "@hooma/ui";
import { HoomaApiError } from "../http";

/** UI feedback resolved at action time, without making API effects depend on the language. */
export function playText(key: string, options?: TranslateOptions) {
  return translate("play", key, options);
}

const localizedErrors: Readonly<Record<string, string>> = {
  AUTH_REQUIRED: "authRequired",
  TEAM_PLAYER_ALREADY_ACTIVE: "alreadyOnTeam",
  EVENT_TIME_INVALID: "invalidTime",
  EVENT_NOT_ACTIVE: "matchNotActive",
  EVENT_FULL: "matchFull",
  EVENT_MANAGE_FORBIDDEN: "eventForbidden",
  EVENT_MEMBER_CONTENT_FORBIDDEN: "eventForbidden",
  EVENT_CHAT_FORBIDDEN: "eventForbidden",
  EVENT_INVITE_NOT_FOUND: "inviteUnavailable",
  EVENT_INVITE_CLOSED: "inviteUnavailable",
  EVENT_INVITE_NOT_AVAILABLE: "inviteUnavailable",
  EVENT_NO_SHOW_WINDOW_CLOSED: "attendanceUnavailable",
  EVENT_NO_SHOW_NOT_ELIGIBLE: "attendanceUnavailable",
  EVENT_ATTENDANCE_WINDOW_CLOSED: "attendanceUnavailable",
  EVENT_ATTENDANCE_NOT_ELIGIBLE: "attendanceUnavailable",
  EVENT_ATTENDANCE_CHECKED_IN: "attendanceCheckedIn",
  EVENT_CHECK_IN_ORGANIZER_ONLY: "checkInOrganizerOnly",
  EVENT_START_IN_PAST: "startInPast",
  PLAY_SHARE_UNAVAILABLE: "communityShareError",
  PLAY_SHARE_ALREADY_PLACED: "communityShareAlreadyPlaced",
  PLAY_SHARE_MEMBER_REQUIRED: "communityShareMemberRequired",
  EVENT_CHECK_IN_NOT_OPEN: "checkInClosed",
  EVENT_CHECK_IN_REQUIRES_CONFIRMED_RSVP: "checkInConfirmed",
  EVENT_NOT_EDITABLE: "matchEnded",
  EVENT_NOT_CANCELLABLE: "matchEnded",
  EVENT_LINEUP_MANAGER_INELIGIBLE: "lineupManagerIneligible",
};

/** Keep the existing auth recovery and server message for any unrecognized failure. */
export function playFailure(
  reason: unknown,
  fallbackKey: string,
  protectedError: (reason: unknown, fallback: string) => string,
): string {
  const message = protectedError(reason, playText(fallbackKey));
  if (currentInterfaceLanguage() === "en" || !(reason instanceof HoomaApiError)) return message;
  const code = reason.code;
  const key = code && Object.hasOwn(localizedErrors, code) ? localizedErrors[code] : undefined;
  return key ? playText(key) : message;
}
