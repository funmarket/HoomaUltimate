import { HoomaApiError } from "../http";
import type { VenuesText } from "./use-venues-text";

const errorTexts = {
  PLACE_IMAGE_TYPE_INVALID: "photoFormatError",
  PLACE_IMAGE_TOO_LARGE: "photoSizeError",
  PLACE_IMAGE_REQUIRED: "photoEmptyError",
  PLACE_IMAGE_STORAGE_NOT_CONFIGURED: "photoUploadUnavailable",
  PLACE_IMAGE_MANAGE_FORBIDDEN: "photoPermission",
  PLACE_VENUE_CONTACT_REQUIRED: "placePhoneInvalid",
  VENUE_GALLERY_INCOMPLETE: "venueGalleryIncomplete",
  VENUE_PLACE_NOT_ELIGIBLE: "errorPlaceEligibility",
  PLACE_VENUE_TIMEZONE_REQUIRED: "invalidTimeZone",
  VENUE_ACTIVE_BOOKINGS: "errorActiveBookings",
  VENUE_RESOURCE_IN_USE: "errorResourceInUse",
  VENUE_REQUEST_LIMIT: "errorRequestLimit",
  VENUE_HOST_APPROVAL_REQUIRED: "errorHostApproval",
  VENUE_OPEN_MATCH_CLOSED: "errorMatchClosed",
  VENUE_MEMBER_NOT_FOUND: "errorMemberNotFound",
  VENUE_ALREADY_JOINED: "errorAlreadyJoined",
  VENUE_ALREADY_INVITED: "errorAlreadyInvited",
  VENUE_INVITE_LIMIT: "errorInviteLimit",
} as const;

/** Only internally assembled user-facing feedback may pass through without API mapping. */
export class VenueFeedbackError extends Error {}

export function venueError(reason: unknown, t: VenuesText, fallback: Parameters<VenuesText>[0]) {
  if (reason instanceof VenueFeedbackError) return reason.message;
  if (reason instanceof HoomaApiError) {
    const known = errorTexts[reason.code as keyof typeof errorTexts];
    if (known) return t(known);
    // The Venue/Place domain uses deliberate public messages for client refusals.
    // Never expose an unexpected server exception or an arbitrary upstream response.
    if (
      reason.status >= 400 &&
      reason.status < 500 &&
      /^(VENUE|PLACE)_[A-Z0-9_]+$/.test(reason.code ?? "") &&
      reason.message.trim()
    ) {
      return reason.message;
    }
    if (reason.code === "VALIDATION_ERROR" && Array.isArray(reason.details)) {
      const issue = reason.details[0] as { path?: unknown; message?: unknown } | undefined;
      if (issue && typeof issue.message === "string") {
        const path = Array.isArray(issue.path)
          ? issue.path
              .filter((part) => typeof part === "string" || typeof part === "number")
              .join(".")
          : "";
        return `${t("invalid")} ${path ? path + ": " : ""}${issue.message}`;
      }
    }
    if (reason.status === 400 || reason.status === 422) return t("invalid");
    if (reason.status === 403) return t("forbidden");
    if (reason.status === 404) return t("missing");
    if (reason.status === 409) return t("conflict");
    if (reason.status === 429) return t("tooMany");
  }
  return t(fallback);
}

export function venueMoney(amountMinor: number, currency: string, language: string) {
  const format = new Intl.NumberFormat(language, { style: "currency", currency });
  return format.format(amountMinor / 10 ** (format.resolvedOptions().maximumFractionDigits ?? 2));
}

export function venueDateTime(value: string, language: string) {
  return new Intl.DateTimeFormat(language, { dateStyle: "medium", timeStyle: "short" }).format(
    new Date(value),
  );
}

/** A booking's day and hours in device time, naming the day once when it starts and ends on it. */
export function venueTimeRange(start: string, end: string, language: string) {
  return new Intl.DateTimeFormat(language, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).formatRange(new Date(start), new Date(end));
}

export function venueLocalDate(timezone: string) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts();
  const part = (type: string) => parts.find((value) => value.type === type)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
}
