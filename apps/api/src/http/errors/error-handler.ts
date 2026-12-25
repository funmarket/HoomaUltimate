import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { EventError, type EventErrorCode } from "../../modules/events/domain/event-error.js";
import {
  AthletesError,
  type AthletesErrorCode,
} from "../../modules/athletes/domain/athletes-error.js";
import {
  IdentityAdminError,
  type IdentityAdminErrorCode,
} from "../../modules/identity/domain/identity-admin-error.js";
import {
  PasswordRecoveryError,
  type PasswordRecoveryErrorCode,
} from "../../modules/identity/domain/password-recovery-error.js";
import {
  UserNotificationError,
  type UserNotificationErrorCode,
} from "../../modules/notifications/domain/user-notification-error.js";
import {
  RequestError,
  type RequestErrorCode,
} from "../../modules/requests/domain/request-error.js";
import { RideError, type RideErrorCode } from "../../modules/rides/shared/domain/ride-error.js";
import {
  TournamentError,
  type TournamentErrorCode,
} from "../../modules/tournaments/domain/tournament-error.js";
import {
  OfficiatingError,
  type OfficiatingErrorCode,
} from "../../modules/officiating/domain/officiating-error.js";
import { GearUpError, type GearUpErrorCode } from "../../modules/gear-up/domain/gear-up-error.js";
import {
  PlaceMediaError,
  type PlaceMediaErrorCode,
} from "../../modules/places/domain/place-media-error.js";
import { PageBannerError } from "../../modules/page-banner/domain/page-banner-error.js";
import { DonationError } from "../../modules/donations/domain/donation-error.js";
import { FundraisingError } from "../../modules/fundraising/domain/fundraising-error.js";
import { AthletesIdentityMediaError } from "../../modules/athletes/domain/athletes-identity-media-error.js";
import { CommunityIdentityMediaError } from "../../modules/communities/domain/community-identity-media-error.js";
import { TeamError } from "../../modules/teams/domain/team-error.js";
import { ArenaPassportError } from "../../modules/arena/domain/arena-passport-error.js";
import { ArenaChallengeError } from "../../modules/arena/domain/arena-challenge-error.js";
import { TrainingError } from "../../modules/training/domain/training-error.js";
import { TeamIdentityMediaError } from "../../modules/teams/domain/team-identity-media-error.js";
import { AvatarError } from "../../modules/identity/domain/avatar-error.js";
import { AppError } from "./app-error.js";

const EVENT_STATUS: Record<EventErrorCode, number> = {
  EVENT_NOT_FOUND: 404,
  EVENT_SHARE_FORBIDDEN: 403,
  EVENT_SHARE_NOT_FOUND: 404,
  COMMUNITY_REQUIRED: 400,
  PLACE_REQUIRED: 400,
  PITCH_BOOKING_NOT_PLAYABLE: 409,
  PITCH_BOOKING_MISMATCH: 400,
  PITCH_BOOKING_ALREADY_OPEN: 409,
  EVENT_MANAGE_FORBIDDEN: 403,
  EVENT_PAYMENTS_NOT_ENABLED: 409,
  EVENT_NOT_EDITABLE: 409,
  EVENT_TIME_INVALID: 400,
  EVENT_VENUE_PIN_INVALID: 400,
  WATCH_CULTURAL_OWNER_REQUIRED: 403,
  WATCH_CULTURAL_POSTER_TYPE_INVALID: 415,
  WATCH_CULTURAL_POSTER_SIZE_INVALID: 413,
  WATCH_CULTURAL_POSTER_INVALID: 415,
  WATCH_CULTURAL_POSTER_STORAGE_UNAVAILABLE: 503,
  WATCH_CULTURAL_POSTER_UPLOAD_FAILED: 503,
  WATCH_CULTURAL_POSTER_NOT_FOUND: 404,
  WATCH_CULTURAL_POSTER_UNAVAILABLE: 503,
  WATCH_MATCH_LOGO_TYPE_INVALID: 415,
  WATCH_MATCH_LOGO_SIZE_INVALID: 413,
  WATCH_MATCH_LOGO_INVALID: 415,
  WATCH_MATCH_LOGO_STORAGE_UNAVAILABLE: 503,
  WATCH_MATCH_LOGO_UPLOAD_FAILED: 503,
  WATCH_MATCH_LOGO_NOT_FOUND: 404,
  WATCH_MATCH_LOGO_UNAVAILABLE: 503,
  WATCH_EVENT_KIND_IMMUTABLE: 409,
  EVENT_NOT_CANCELLABLE: 409,
  EVENT_NOT_COMPLETABLE: 409,
  EVENT_FULL: 409,
  EVENT_NOT_ACTIVE: 409,
  EVENT_CREATOR_PARTICIPATION_FORBIDDEN: 409,
  EVENT_INVITE_NOT_AVAILABLE: 409,
  EVENT_INVITE_SELF: 409,
  EVENT_INVITE_ALREADY_JOINED: 409,
  EVENT_INVITE_NOT_ELIGIBLE: 409,
  EVENT_INVITE_NOT_FOUND: 404,
  EVENT_INVITE_CLOSED: 409,
  RSVP_ALREADY_ATTENDED: 409,
  EVENT_NO_SHOW_WINDOW_CLOSED: 409,
  EVENT_RECONFIRMATION_UNAVAILABLE: 409,
  EVENT_NO_SHOW_NOT_ELIGIBLE: 409,
  EVENT_MEMBER_CONTENT_FORBIDDEN: 403,
  EVENT_FORMATION_INVALID_PLAYER: 400,
  EVENT_FORMATION_DUPLICATE_PLAYER: 400,
  EVENT_FORMATION_STALE: 409,
  EVENT_LINEUP_MANAGER_INELIGIBLE: 400,
  EVENT_FORMATION_INVALID_CONTEXT: 409,
  EVENT_FORMATION_FORMAT_MISMATCH: 409,
  EVENT_FORMATION_INVALID_SLOT_COUNT: 400,
  EVENT_CHECK_IN_REQUIRES_CONFIRMED_RSVP: 403,
  EVENT_CHECK_IN_NOT_OPEN: 409,
  EVENT_CHECK_IN_ORGANIZER_ONLY: 409,
  EVENT_START_IN_PAST: 400,
  EVENT_ATTENDANCE_WINDOW_CLOSED: 409,
  EVENT_ATTENDANCE_NOT_ELIGIBLE: 409,
  EVENT_ATTENDANCE_CHECKED_IN: 409,
  EVENT_CHAT_FORBIDDEN: 403,
  EVENT_CHAT_INACTIVE: 409,
};

const ATHLETES_STATUS: Record<AthletesErrorCode, number> = {
  ATHLETES_NOT_FOUND: 404,
  ATHLETES_JOIN_REQUEST_NOT_FOUND: 404,
  ATHLETES_MEMBER_REQUIRED: 403,
  ATHLETES_FOUNDER_REQUIRED: 403,
  ATHLETES_MANAGER_REQUIRED: 403,
  ATHLETES_USER_NOT_FOUND: 404,
  ATHLETES_MEMBER_NOT_FOUND: 404,
  ATHLETES_FOUNDER_REMOVE_FORBIDDEN: 409,
  ATHLETES_MODERATOR_SCOPE: 403,
  ATHLETES_FOUNDER_ROLE_FORBIDDEN: 409,
  ATHLETES_CONFLICT: 409,
  ATHLETES_HERO_STORAGE_NOT_CONFIGURED: 503,
  ATHLETES_HERO_UNAVAILABLE: 503,
  ATHLETES_PHOTO_NOT_FOUND: 404,
  ATHLETES_PHOTO_REQUIRED: 400,
  ATHLETES_PHOTO_TYPE_INVALID: 415,
  ATHLETES_PHOTO_TOO_LARGE: 413,
  ATHLETES_PHOTO_STORAGE_NOT_CONFIGURED: 503,
  ATHLETES_PHOTO_UPLOAD_FAILED: 503,
  ATHLETES_PHOTO_UNAVAILABLE: 503,
  ATHLETES_CALENDAR_ENTRY_NOT_FOUND: 404,
  ATHLETES_CALENDAR_ENTRY_CANCELLED: 409,
  ATHLETES_CALENDAR_ENTRY_RESERVATION_LOCKED: 409,
  ATHLETES_CALENDAR_TIME_INVALID: 400,
  ATHLETES_CALENDAR_MEDIA_NOT_FOUND: 404,
  ATHLETES_CALENDAR_MEDIA_REQUIRED: 400,
  ATHLETES_CALENDAR_MEDIA_TYPE_INVALID: 415,
  ATHLETES_CALENDAR_MEDIA_TOO_LARGE: 413,
  ATHLETES_CALENDAR_MEDIA_STORAGE_NOT_CONFIGURED: 503,
  ATHLETES_CALENDAR_MEDIA_UPLOAD_FAILED: 503,
  ATHLETES_CALENDAR_MEDIA_UNAVAILABLE: 503,
};

const OFFICIATING_STATUS: Record<OfficiatingErrorCode, number> = {
  OFFICIATING_FIXTURE_NOT_FOUND: 404,
  OFFICIATING_OFFICIAL_NOT_FOUND: 404,
  OFFICIATING_FORBIDDEN: 403,
  OFFICIATING_NOT_ENABLED: 409,
  OFFICIATING_NOT_READY: 409,
  OFFICIATING_REVISION_CONFLICT: 409,
  OFFICIATING_INVALID_TRANSITION: 409,
  OFFICIATING_STOPPAGE_CONFLICT: 409,
  OFFICIATING_EVENT_NOT_ALLOWED: 409,
  OFFICIATING_PARTICIPANT_INVALID: 422,
  OFFICIATING_ASSIGNMENT_CONFLICT: 409,
  OFFICIATING_REPLACEMENT_UNAVAILABLE_LIVE: 409,
  OFFICIATING_OFFICIAL_NOT_ELIGIBLE: 422,
  OFFICIATING_INVITE_UNAVAILABLE: 410,
  OFFICIATING_INVITE_WRONG_ACCOUNT: 403,
  OFFICIATING_COMMAND_CONFLICT: 409,
  OFFICIATING_SUBSTITUTION_INVALID: 422,
  OFFICIATING_CARD_LINK_INVALID: 422,
  OFFICIATING_CONFIRMATION_NOT_ENABLED: 409,
  OFFICIATING_MATCH_CONTEXT_INVALID: 500,
  OFFICIATING_DEVICE_CONFLICT: 409,
};

const TOURNAMENT_STATUS: Record<TournamentErrorCode, number> = {
  TOURNAMENT_NOT_FOUND: 404,
  TOURNAMENT_ENTRY_NOT_FOUND: 404,
  TOURNAMENT_MATCH_NOT_FOUND: 404,
  TOURNAMENT_TEAM_NOT_AVAILABLE: 404,
  TOURNAMENT_VENUE_UNAVAILABLE: 503,
  TOURNAMENT_FORBIDDEN: 403,
  TOURNAMENT_TEAM_MANAGER_REQUIRED: 403,
  TOURNAMENT_NOT_OPEN: 409,
  TOURNAMENT_FIXTURE_OFFICIATED: 409,
  TOURNAMENT_LINEUP_FROZEN: 409,
  TOURNAMENT_LINEUP_LOCKED: 409,
  TOURNAMENT_LINEUP_INVALID: 400,
  TOURNAMENT_LINEUP_OPPOSING_SIDE: 409,
  TOURNAMENT_NOT_IN_PROGRESS: 409,
  TOURNAMENT_NOT_CANCELLABLE: 409,
  TOURNAMENT_FULL: 409,
  TOURNAMENT_ENTRY_EXISTS: 409,
  TOURNAMENT_ENTRY_NOT_DECIDABLE: 409,
  TOURNAMENT_ENTRY_REVISION_CONFLICT: 409,
  TOURNAMENT_PENDING_ENTRIES: 409,
  TOURNAMENT_NOT_ENOUGH_TEAMS: 409,
  TOURNAMENT_MATCH_NOT_READY: 409,
  TOURNAMENT_MATCH_RESULT_RECORDED: 409,
  TOURNAMENT_MATCH_NOT_COMPLETED: 409,
  TOURNAMENT_CORRECTION_BLOCKED: 409,
  TOURNAMENT_SEED_ORDER_INVALID: 422,
  TOURNAMENT_DRAW_STALE: 409,
  TOURNAMENT_RESULT_INVALID: 422,
};

const RIDE_STATUS: Record<RideErrorCode, number> = {
  RIDE_DESTINATION_REQUIRED: 400,
  RIDE_DESTINATION_STRATEGY_CONFLICT: 400,
  RIDE_DRIVER_CANNOT_PARTICIPATE: 409,
  RIDE_COMPENSATION_INVALID: 400,
  RIDE_COMPENSATION_PAYMENT_FORBIDDEN: 409,
  RIDE_OFFER_STATUS_TRANSITION_INVALID: 409,
  RIDE_REQUEST_STATUS_TRANSITION_INVALID: 409,
  RIDE_PARTICIPATION_STATUS_TRANSITION_INVALID: 409,
  RIDE_ALREADY_POSTED: 409,
  RIDE_DRIVER_PHONE_REQUIRED: 403,
  RIDE_PHONE_NOT_VERIFIED: 409,
  RIDE_PHONE_SHARE_FORBIDDEN: 403,
  RIDE_OFFER_NOT_FOUND: 404,
  RIDE_OFFER_NOT_MUTABLE: 409,
  RIDE_OFFER_TERMS_LOCKED: 409,
  RIDE_OFFER_TERMS_CHANGED: 409,
  RIDE_DROPOFF_INVALID: 400,
  RIDE_STOPS_FORBIDDEN: 403,
  RIDE_REQUEST_NOT_FOUND: 404,
  RIDE_REQUEST_NOT_MUTABLE: 409,
  RIDE_PARTICIPATION_NOT_AVAILABLE: 409,
  RIDE_PARTICIPATION_REJECTED: 409,
  RIDE_PARTICIPATION_NOT_FOUND: 404,
  RIDE_PARTICIPATION_CANCEL_FORBIDDEN: 403,
  RIDE_PICKUP_NOT_AVAILABLE: 409,
  RIDE_JOURNEY_NOT_AVAILABLE: 409,
  RIDE_MEETING_POINT_NOT_AVAILABLE: 409,
  RIDE_MEETING_POINT_FORBIDDEN: 403,
  RIDE_PRIVATE_LOCATION_FORBIDDEN: 403,
  RIDE_VEHICLE_PHOTO_NOT_FOUND: 404,
  RIDE_VEHICLE_PHOTO_REQUIRED: 400,
  RIDE_VEHICLE_PHOTO_TYPE_INVALID: 415,
  RIDE_VEHICLE_PHOTO_TOO_LARGE: 413,
  RIDE_VEHICLE_PHOTO_STORAGE_NOT_CONFIGURED: 503,
  RIDE_VEHICLE_PHOTO_UPLOAD_FAILED: 503,
  RIDE_VEHICLE_PHOTO_UNAVAILABLE: 503,
  RIDE_DRIVER_PROFILE_NOT_FOUND: 404,
  RIDE_DRIVER_PROFILE_INVALID: 400,
  RIDE_DRIVER_REGISTRATION_INCOMPLETE: 409,
  RIDE_DRIVER_DISPLAY_REVIEW_STALE: 409,
  RIDE_DRIVER_REGISTRATION_UPLOAD_BUSY: 429,
  RIDE_DRIVER_PROFILE_PHOTO_NOT_FOUND: 404,
  RIDE_DRIVER_PROFILE_PHOTO_TYPE_INVALID: 415,
  RIDE_DRIVER_PROFILE_PHOTO_TOO_LARGE: 413,
  RIDE_DRIVER_PROFILE_PHOTO_STORAGE_UNAVAILABLE: 503,
  RIDE_DRIVER_PROFILE_PHOTO_UPLOAD_FAILED: 503,
  RIDE_DRIVER_PROFILE_PHOTO_UNAVAILABLE: 503,
  RIDE_DRIVER_CARD_NOT_FOUND: 404,
  RIDE_DRIVER_CARD_PHOTO_NOT_FOUND: 404,
  RIDE_DRIVER_REPORT_FORBIDDEN: 403,
  RIDE_DRIVER_REPORT_NOT_FOUND: 404,
  RIDE_OFFER_STATUS_NOT_CHANGED: 409,
  RIDE_REQUEST_STATUS_NOT_CHANGED: 409,
  RIDE_PARTICIPATION_STATUS_NOT_CHANGED: 409,
  RIDE_OFFER_MANAGE_FORBIDDEN: 403,
  RIDE_REQUEST_MANAGE_FORBIDDEN: 403,
  RIDE_REQUEST_RESPONSE_FORBIDDEN: 403,
  RIDE_REQUEST_RESPONSE_NOT_FOUND: 404,
  RIDE_REQUEST_RESPONSE_NOT_AVAILABLE: 409,
  RIDE_REQUEST_DRIVER_SELECTION_REQUIRED: 409,
  RIDE_REQUEST_PICKUP_NOT_SAVED: 409,
  RIDE_DESTINATION_EVENT_NOT_FOUND: 404,
  RIDE_DESTINATION_PLACE_NOT_FOUND: 404,
  RIDE_PICKUP_PLACE_NOT_FOUND: 404,
  RIDE_PICKUP_EVENT_NOT_FOUND: 404,
  RIDE_PICKUP_REFERENCE_WITHOUT_COORDINATES: 400,
  RIDE_MATCH_DAY_CONTEXT_REQUIRED: 400,
  RIDE_MATCH_DAY_LEG_IMMUTABLE: 409,
  RIDE_MATCH_DAY_DESTINATION_NOT_ELIGIBLE: 400,
  RIDE_MATCH_DAY_PICKUP_NOT_ELIGIBLE: 400,
  RIDE_MATCH_DAY_PICKUP_REQUIRED: 400,
  RIDE_MATCH_DAY_COORDINATES_REQUIRED: 400,
  RIDE_JOURNEY_CONFLICT: 400,
  RIDE_TEAMS_STADIUM_ONLY: 400,
  RIDE_ENDPOINT_POLICY_CONTEXT_REQUIRED: 400,
  RIDE_ENDPOINT_POLICY_IMMUTABLE: 409,
  RIDE_HOOMA_PLACE_DESTINATION_NOT_ELIGIBLE: 400,
  RIDE_HOOMA_PLACE_PICKUP_NOT_ELIGIBLE: 400,
  RIDE_CURRENT_LOCATION_PICKUP_REQUIRED: 400,
  RIDE_LOCATION_PROVIDER_UNAVAILABLE: 503,
  RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN: 403,
  RIDE_REQUEST_DRIVER_NOT_AVAILABLE: 409,
  RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY: 409,
  RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN: 403,
  RIDE_WHISTLE_FORBIDDEN: 403,
  RIDE_PARTICIPATION_WHISTLE_FORBIDDEN: 403,
  RIDE_REQUEST_RESPONSE_WHISTLE_FORBIDDEN: 403,
};

const REQUEST_STATUS: Record<RequestErrorCode, number> = {
  REQUEST_NOT_FOUND: 404,
  REQUEST_COMMUNITY_PUBLISHER_FORBIDDEN: 403,
  REQUEST_TEAM_PUBLISHER_FORBIDDEN: 403,
  REQUEST_ATHLETES_PUBLISHER_FORBIDDEN: 403,
  REQUEST_AUDIENCE_MEMBERSHIP_REQUIRED: 403,
  REQUEST_NOT_RESPONDABLE: 409,
  REQUEST_SELF_RESPONSE_FORBIDDEN: 409,
  REQUEST_RESPONSE_ALREADY_EXISTS: 409,
  REQUEST_RESPONSE_NOT_PENDING: 409,
  REQUEST_RESPONSE_NOT_WITHDRAWABLE: 409,
  REQUEST_STATUS_CONFLICT: 409,
  REQUEST_NOT_MUTABLE: 409,
  REQUEST_TAXONOMY_INVALID: 400,
  REQUEST_PRODUCT_METADATA_FORBIDDEN: 400,
  REQUEST_CUSTOM_NEED_FORBIDDEN: 400,
  REQUEST_CUSTOM_NEED_REQUIRED: 400,
  REQUEST_IMAGE_NOT_FOUND: 404,
  REQUEST_IMAGE_REQUIRED: 400,
  REQUEST_IMAGE_TYPE_INVALID: 415,
  REQUEST_IMAGE_TOO_LARGE: 413,
  REQUEST_IMAGE_STORAGE_NOT_CONFIGURED: 503,
  REQUEST_IMAGE_UPLOAD_FAILED: 503,
  REQUEST_IMAGE_UNAVAILABLE: 503,
};

const GEAR_UP_STATUS: Record<GearUpErrorCode, number> = {
  GEAR_UP_SHOP_NOT_FOUND: 404,
  GEAR_UP_MANAGE_FORBIDDEN: 403,
  GEAR_UP_REVIEW_NOT_PENDING: 409,
  GEAR_UP_PRODUCT_NOT_FOUND: 404,
  GEAR_UP_PRODUCT_MANAGE_FORBIDDEN: 403,
  GEAR_UP_PRODUCT_MEDIA_MANAGE_FORBIDDEN: 403,
  GEAR_UP_PRODUCT_IMAGE_TYPE_INVALID: 415,
  GEAR_UP_PRODUCT_IMAGE_REQUIRED: 400,
  GEAR_UP_PRODUCT_IMAGE_TOO_LARGE: 413,
  GEAR_UP_PRODUCT_IMAGE_STORAGE_NOT_CONFIGURED: 503,
  GEAR_UP_PRODUCT_IMAGE_UPLOAD_FAILED: 503,
  GEAR_UP_PRODUCT_IMAGE_NOT_FOUND: 404,
  GEAR_UP_PRODUCT_IMAGE_UNAVAILABLE: 503,
  GEAR_UP_PRODUCT_IMAGE_LIMIT_REACHED: 409,
  GEAR_UP_PRODUCT_IMAGE_ORDER_INVALID: 400,
};

const IDENTITY_ADMIN_STATUS: Record<IdentityAdminErrorCode, number> = {
  USER_SEARCH_QUERY_REQUIRED: 400,
  USER_NOT_FOUND: 404,
  USER_SESSION_REVOCATION_REASON_REQUIRED: 400,
  USER_SESSION_REVOCATION_TARGET_FORBIDDEN: 403,
  USER_SANCTION_REASON_REQUIRED: 400,
  USER_SANCTION_TARGET_FORBIDDEN: 403,
  USER_SANCTION_DURATION_REQUIRED: 400,
  USER_SANCTION_NOT_FOUND: 404,
};

const USER_NOTIFICATION_STATUS: Record<UserNotificationErrorCode, number> = {
  USER_NOTIFICATION_NOT_FOUND: 404,
  USER_NOTIFICATION_INVALID_CURSOR: 400,
};

const PASSWORD_RECOVERY_STATUS: Record<PasswordRecoveryErrorCode, number> = {
  PASSWORD_RECOVERY_INVALID: 400,
};

const PLACE_MEDIA_STATUS: Record<PlaceMediaErrorCode, number> = {
  PLACE_NOT_FOUND: 404,
  PLACE_IMAGE_NOT_FOUND: 404,
  PLACE_IMAGE_STALE: 409,
  PLACE_IMAGE_REQUIRED: 422,
  PLACE_IMAGE_TYPE_INVALID: 422,
  PLACE_IMAGE_TOO_LARGE: 413,
  PLACE_IMAGE_STORAGE_NOT_CONFIGURED: 503,
  PLACE_IMAGE_MANAGE_FORBIDDEN: 403,
  PLACE_IMAGE_LIMIT_REACHED: 409,
  PLACE_IMAGE_ORDER_INVALID: 422,
};

export const errorHandler: ErrorRequestHandler = (error, _request, response, _next) => {
  void _next;

  if (error instanceof EventError) {
    response
      .status(EVENT_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof AthletesError) {
    response
      .status(ATHLETES_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof OfficiatingError) {
    response
      .status(OFFICIATING_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof TournamentError) {
    response.status(TOURNAMENT_STATUS[error.code]).json({
      error: {
        code: error.code,
        message: error.message,
        ...(error.details && { details: error.details }),
      },
    });
    return;
  }
  if (error instanceof RideError) {
    response
      .status(RIDE_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof RequestError) {
    response
      .status(REQUEST_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof DonationError) {
    const status =
      error.code === "DONATION_NOT_FOUND" || error.code === "DONATION_IMAGE_NOT_FOUND"
        ? 404
        : error.code.includes("FORBIDDEN")
          ? 403
          : error.code.includes("TYPE_INVALID")
            ? 415
            : error.code.includes("SIZE_INVALID")
              ? 413
              : error.code.includes("STORAGE_UNAVAILABLE") ||
                  error.code.includes("UPLOAD_FAILED") ||
                  error.code.includes("IMAGE_UNAVAILABLE")
                ? 503
                : error.code.includes("INVALID")
                  ? 400
                  : 409;
    response.status(status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof FundraisingError) {
    const status =
      error.code === "FUNDRAISER_NOT_FOUND"
        ? 404
        : error.code.includes("FORBIDDEN")
          ? 403
          : error.code.includes("INVALID")
            ? 400
            : 409;
    response.status(status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof GearUpError) {
    response
      .status(GEAR_UP_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof IdentityAdminError) {
    response
      .status(IDENTITY_ADMIN_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof UserNotificationError) {
    response
      .status(USER_NOTIFICATION_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof PasswordRecoveryError) {
    response
      .status(PASSWORD_RECOVERY_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof PlaceMediaError) {
    response
      .status(PLACE_MEDIA_STATUS[error.code])
      .json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof TrainingError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof PageBannerError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (
    error instanceof CommunityIdentityMediaError ||
    error instanceof TeamIdentityMediaError ||
    error instanceof AvatarError ||
    error instanceof AthletesIdentityMediaError
  ) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof TeamError) {
    response.status(error.statusCode).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof ArenaChallengeError || error instanceof ArenaPassportError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof AppError) {
    response.status(error.statusCode).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        issues: error.issues,
      },
    });
    return;
  }
  if (isRequestBodyError(error)) {
    const status = error.statusCode ?? error.status ?? 400;
    response.status(status).json({
      error: {
        code: status === 413 ? "PAYLOAD_TOO_LARGE" : "REQUEST_BODY_INVALID",
        message: status === 413 ? "Request body is too large" : "Request body is invalid",
      },
    });
    return;
  }
  console.error(error);
  response
    .status(500)
    .json({ error: { code: "INTERNAL_ERROR", message: "Unexpected server error" } });
};

function isRequestBodyError(
  error: unknown,
): error is { readonly status?: number; readonly statusCode?: number } {
  if (!error || typeof error !== "object") return false;
  const candidate = error as {
    readonly status?: unknown;
    readonly statusCode?: unknown;
    readonly type?: unknown;
  };
  const status = candidate.status;
  const statusCode = candidate.statusCode;
  if (candidate.type !== "entity.parse.failed" && candidate.type !== "entity.too.large") {
    return false;
  }
  return status === 400 || status === 413 || statusCode === 400 || statusCode === 413;
}
