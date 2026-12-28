import { useId } from "react";
import type { PasswordRecoveryCodeResponse } from "@hooma/contracts/auth-recovery";
import type { UserNotificationItem } from "@hooma/frontend/shell";
import { AccountMenuShieldIcon, AccountMenuWhistleIcon } from "@hooma/ui/shell";
import type { InboxText } from "./use-inbox-text";
import { ActivityTime } from "../activity/ActivityTime";

function notificationTitle(item: UserNotificationItem, t: InboxText): string {
  if (item.type === "PASSWORD_RECOVERY") return t("titlePasswordRecovery", "Password recovery");
  if (item.type === "TOURNAMENT_TEAM_INVITED")
    return t("titleTournamentTeamInvited", "Tournament invitation");
  if (item.type === "TOURNAMENT_TEAM_INVITE_ACCEPTED")
    return t("titleTournamentInviteAccepted", "Tournament invitation accepted");
  if (item.type === "TOURNAMENT_TEAM_INVITE_DECLINED")
    return t("titleTournamentInviteDeclined", "Tournament invitation declined");
  if (item.type === "TEAM_CHALLENGE_RECEIVED")
    return t("titleTeamChallengeReceived", "New Team challenge");
  if (item.type === "TEAM_CHALLENGE_ACCEPTED")
    return t("titleTeamChallengeAccepted", "Challenge accepted");
  if (item.type === "TEAM_CHALLENGE_DECLINED")
    return t("titleTeamChallengeDeclined", "Challenge declined");
  if (item.type === "ARENA_CHALLENGE_RECEIVED")
    return t("titleArenaChallengeReceived", "New Arena challenge");
  if (item.type === "ARENA_CHALLENGE_ACCEPTED")
    return t("titleArenaChallengeAccepted", "Arena challenge accepted");
  if (item.type === "ARENA_CHALLENGE_DECLINED")
    return t("titleArenaChallengeDeclined", "Arena challenge declined");
  if (item.type === "ARENA_CHALLENGE_CANCELLED")
    return t("titleArenaChallengeCancelled", "Arena challenge cancelled");
  if (item.type === "ARENA_CHALLENGE_EXPIRED")
    return t("titleArenaChallengeExpired", "Arena challenge expired");
  if (item.type === "ARENA_CHALLENGE_LIVE") return t("titleArenaLive", "Live now in the Arena");
  if (item.type === "ARENA_RESULT_PROPOSED")
    return t("titleArenaResultProposed", "Arena result submitted");
  if (item.type === "ARENA_RESULT_CONFIRMED")
    return t("titleArenaResultConfirmed", "Arena result confirmed");
  if (item.type === "ARENA_RESULT_DISPUTED")
    return t("titleArenaResultDisputed", "Arena result disputed");
  if (item.type === "ARENA_SETTLE_PROPOSED")
    return t("titleArenaSettleProposed", "Settle it live?");
  if (item.type === "ARENA_NO_RESULT") return t("titleArenaNoResult", "Arena: no result");
  if (item.type === "ARENA_OPEN_TAKEN")
    return t("titleArenaOpenTaken", "Someone wants your challenge");
  if (item.type === "ARENA_OPEN_CHOSEN") return t("titleArenaOpenChosen", "You were chosen");
  if (item.type === "TEAM_MEMBERSHIP_REMOVED")
    return t("titleTeamMembershipRemoved", "Team membership ended");
  if (item.type === "TEAM_OFFER_RECEIVED")
    return t("titleTeamOfferReceived", "New Team invitation");
  if (item.type === "TEAM_OFFER_ACCEPTED")
    return t("titleTeamOfferAccepted", "Team invitation accepted");
  if (item.type === "TEAM_OFFER_DECLINED")
    return t("titleTeamOfferDeclined", "Team invitation declined");
  if (item.type === "PITCH_BOOKING_CREATED")
    return t("titlePitchBookingCreated", "New Pitch booking");
  if (item.type === "PITCH_BOOKING_CANCELLED")
    return t("titlePitchBookingCancelled", "Pitch booking cancelled");
  if (item.type === "PITCH_BOOKING_PAYMENT_CONFIRMED")
    return t("titlePitchBookingPaymentConfirmed", "Pitch payment confirmed");
  if (item.type === "PITCH_BOOKING_CONFIRMED")
    return t("titlePitchBookingConfirmed", "Pitch booking confirmed");
  if (item.type === "PITCH_APPLICATION_APPROVED")
    return t("titlePitchApplicationApproved", "Pitch approved");
  if (item.type === "PITCH_APPLICATION_REJECTED")
    return t("titlePitchApplicationRejected", "Pitch not approved");
  if (item.type === "PITCH_UPDATE_REJECTED")
    return t("titlePitchUpdateRejected", "Pitch update not approved");
  if (item.type === "PITCH_BOOKING_NO_SHOW")
    return t("titlePitchBookingNoShow", "Pitch no-show recorded");
  if (item.type === "RIDE_TRIP_REQUESTED")
    return t("titleRideTripRequested", "A trip request for you");
  if (item.type === "RIDE_RESPONSE_RECEIVED")
    return t("titleRideResponseReceived", "A driver responded");
  if (item.type === "RIDE_DRIVER_SELECTED")
    return t("titleRideDriverSelected", "You were selected for a Ride");
  if (item.type === "RIDE_RESPONSE_REJECTED")
    return t("titleRideResponseRejected", "Ride response declined");
  if (item.type === "RIDE_REQUEST_FULFILLED")
    return t("titleRideRequestFulfilled", "Ride request completed");
  if (item.type === "RIDE_REQUEST_CANCELLED")
    return t("titleRideRequestCancelled", "Ride request cancelled");
  if (item.type === "RIDE_REQUEST_EXPIRED")
    return t("titleRideRequestExpired", "Ride request expired");
  if (item.type === "RIDE_OFFER_PARTICIPATION_CHANGED")
    return t("titleRideOfferParticipationChanged", "Ride booking updated");
  if (item.type === "PITCH_GAME_SHARED") return t("titlePitchGameShared", "Game booked");
  if (item.type === "EVENT_CANCELLED_PITCH_BOOKING")
    return t("titleEventCancelledPitchBooking", "Game cancelled");
  if (item.type === "EVENT_RECONFIRMATION_REMINDER")
    return t("titleEventReconfirmationReminder", "Still coming?");
  if (item.type === "EVENT_CANCELLED") return t("titleEventCancelled", "Game cancelled");
  if (item.type === "EVENT_WAITLIST_PROMOTED") return t("titleEventWaitlistPromoted", "You are in");
  if (item.type === "EVENT_INVITATION_RECEIVED")
    return t("titleEventInvitationReceived", "Game invitation");
  if (item.type === "TEAM_GAME_GUEST_INVITED")
    return t("titleTeamGameGuestInvited", "Match invitation");
  if (item.type === "TEAM_GAME_SCHEDULE_PROPOSED")
    return t("titleTeamGameScheduleProposed", "Match time proposed");
  if (item.type === "TEAM_GAME_CANCELLED") return t("titleTeamGameCancelled", "Match cancelled");
  if (item.type === "TEAM_GAME_CHECK_IN_OPEN")
    return t("titleTeamGameCheckInOpen", "Check-in is open");
  if (item.type === "TEAM_GAME_SCHEDULE_CONFIRMED")
    return t("titleTeamGameScheduleConfirmed", "Match time confirmed");
  if (item.type === "TEAM_GAME_SCHEDULE_DECLINED")
    return t("titleTeamGameScheduleDeclined", "Match time declined");
  if (item.type === "TEAM_GAME_SQUAD_SELECTED")
    return t("titleTeamGameSquadSelected", "Selected for a match");
  if (item.type === "TEAM_GAME_FORMATION_STARTER")
    return t("titleTeamGameFormationStarter", "You are starting");
  if (item.type === "TEAM_YELLOW_CARD_ISSUED")
    return t("titleTeamYellowCardIssued", "Team yellow card");
  if (item.type === "TEAM_RED_CARD_ISSUED") return t("titleTeamRedCardIssued", "Team red card");
  if (item.type === "TEAM_CARD_VOIDED") return t("titleTeamCardVoided", "Team card voided");
  if (item.type === "TEAM_GAME_SQUAD_REMOVED")
    return t("titleTeamGameSquadRemoved", "Removed from a match squad");
  if (item.type === "TEAM_PLAYER_ADDED") return t("titleTeamPlayerAdded", "Added to a Team");
  if (item.type === "TEAM_ASSISTANT_ASSIGNED")
    return t("titleTeamAssistantAssigned", "Made Assistant");
  if (item.type === "TEAM_ASSISTANT_REVOKED")
    return t("titleTeamAssistantRevoked", "Assistant role ended");
  if (item.type === "TEAM_JOIN_REQUEST_RECEIVED")
    return t("titleTeamJoinRequestReceived", "Join request");
  if (item.type === "TEAM_JOIN_REQUEST_ACCEPTED")
    return t("titleTeamJoinRequestAccepted", "Join request accepted");
  if (item.type === "TEAM_JOIN_REQUEST_DECLINED")
    return t("titleTeamJoinRequestDeclined", "Join request declined");
  if (item.type === "PITCH_SLOT_AVAILABLE")
    return t("titlePitchSlotAvailable", "Pitch time opened");
  if (item.type === "MODERATION_YELLOW_CARD")
    return t("titleModerationYellowCard", "Yellow card warning");
  if (item.type === "MODERATION_SECOND_YELLOW_CARD")
    return t("titleModerationSecondYellowCard", "Second yellow card warning");
  if (item.type === "MODERATION_RED_CARD_BAN")
    return t("titleModerationRedCardBan", "Red card — banned for one week");
  if (item.type === "MODERATION_TEMPORARY_BAN")
    return t("titleModerationTemporaryBan", "Temporary ban");
  if (item.type === "MODERATION_READ_ONLY")
    return t("titleModerationReadOnly", "Read-only restriction");
  if (item.type === "MODERATION_ACCOUNT_DISABLED")
    return t("titleModerationAccountDisabled", "Account disabled");
  if (item.type === "MODERATION_SANCTION_CLEARED")
    return t("titleModerationSanctionCleared", "Sanction cleared");
  if (item.type === "RIDE_WHISTLE") return t("titleRideWhistle", "New ride whistle");
  return t("titleDirectUserWhistle", "New whistle");
}

function notificationDetail(
  item: UserNotificationItem,
  recovery: PasswordRecoveryCodeResponse | undefined,
  telegramRuntime: boolean,
  recoveryResolved: boolean,
  t: InboxText,
): string | undefined {
  if (item.type === "PASSWORD_RECOVERY") {
    if (telegramRuntime && recovery && Date.parse(recovery.expiresAt) > Date.now()) {
      return t("recoveryCode", "Recovery code: {{code}} · Expires {{time}}", {
        code: recovery.code,
        time: new Date(recovery.expiresAt).toLocaleTimeString(),
      });
    }
    if (recoveryResolved)
      return t(
        "recoveryHidden",
        "Recovery code hidden. Start a new password recovery request if needed.",
      );
    return telegramRuntime
      ? t("recoveryTap", "Tap to view your one-time Web password recovery code")
      : t("recoveryOpen", "Open HOOMA in Telegram to view your recovery code");
  }
  if (item.type === "TOURNAMENT_TEAM_INVITED")
    return t(
      "detailTournamentTeamInvited",
      "Your team was invited to a tournament. Open the entry to respond.",
    );
  if (item.type === "TOURNAMENT_TEAM_INVITE_ACCEPTED")
    return t("detailTournamentInviteAccepted", "The team accepted your tournament invitation.");
  if (item.type === "TOURNAMENT_TEAM_INVITE_DECLINED")
    return t("detailTournamentInviteDeclined", "The team declined your tournament invitation.");
  if (item.type === "TEAM_CHALLENGE_RECEIVED")
    return t("detailTeamChallengeReceived", "Your Team received a challenge. Open it to respond.");
  if (item.type === "TEAM_CHALLENGE_ACCEPTED")
    return t("detailTeamChallengeAccepted", "The other Team accepted your challenge.");
  if (item.type === "TEAM_CHALLENGE_DECLINED")
    return t("detailTeamChallengeDeclined", "The other Team declined your challenge.");
  if (item.type === "ARENA_CHALLENGE_RECEIVED")
    return t(
      "detailArenaChallengeReceived",
      "You received a sporting challenge. Open it to respond.",
    );
  if (item.type === "ARENA_CHALLENGE_ACCEPTED")
    return t("detailArenaChallengeAccepted", "Your sporting challenge was accepted.");
  if (item.type === "ARENA_CHALLENGE_DECLINED")
    return t("detailArenaChallengeDeclined", "Your sporting challenge was declined.");
  if (item.type === "ARENA_CHALLENGE_CANCELLED")
    return t("detailArenaChallengeCancelled", "A pending sporting challenge was cancelled.");
  if (item.type === "ARENA_CHALLENGE_EXPIRED")
    return t("detailArenaChallengeExpired", "A pending sporting challenge expired.");
  if (item.type === "ARENA_CHALLENGE_LIVE")
    return t("detailArenaLive", "Two athletes are going live. Watch them and vote.");
  if (item.type === "ARENA_RESULT_PROPOSED")
    return t("detailArenaResultProposed", "The other athlete added the score. Is it right?");
  if (item.type === "ARENA_RESULT_CONFIRMED")
    return t("detailArenaResultConfirmed", "The result of your challenge is confirmed.");
  if (item.type === "ARENA_RESULT_DISPUTED")
    return t("detailArenaResultDisputed", "You two don't agree on the score. Settle it live.");
  if (item.type === "ARENA_SETTLE_PROPOSED")
    return t(
      "detailArenaSettleProposed",
      "The other athlete picked a time to settle it live. Do you agree?",
    );
  if (item.type === "ARENA_NO_RESULT")
    return t("detailArenaNoResult", "Your challenge ended without a result.");
  if (item.type === "ARENA_OPEN_TAKEN")
    return t("detailArenaOpenTaken", "Open it and choose who you fight.");
  if (item.type === "ARENA_OPEN_CHOSEN")
    return t("detailArenaOpenChosen", "The challenge is on. Open it to see the terms.");
  if (item.type === "TEAM_MEMBERSHIP_REMOVED")
    return t("detailTeamMembershipRemoved", "A Team manager ended your membership.");
  if (item.type === "MODERATION_SANCTION_CLEARED") {
    return t("lifted", "Lifted {{date}}", { date: new Date(item.createdAt).toLocaleString() });
  }
  if (item.type === "PITCH_SLOT_AVAILABLE") {
    return t(
      "detailPitchSlotAvailable",
      "A time you watched may be available. Check the current venue schedule.",
    );
  }
  if (item.type === "RIDE_TRIP_REQUESTED")
    return t("detailRideTripRequested", "A member asked you to drive them. Only you can see it.");
  if (item.type === "RIDE_RESPONSE_RECEIVED")
    return t("detailRideResponseReceived", "A driver replied to your request.");
  if (item.type === "RIDE_DRIVER_SELECTED")
    return t("detailRideDriverSelected", "The Request owner selected you.");
  if (item.type === "RIDE_RESPONSE_REJECTED")
    return t("detailRideResponseRejected", "This response is no longer active.");
  if (item.type === "RIDE_REQUEST_FULFILLED")
    return t("detailRideRequestFulfilled", "This Ride request was completed.");
  if (item.type === "RIDE_REQUEST_CANCELLED")
    return t("detailRideRequestCancelled", "This Ride request was cancelled.");
  if (item.type === "RIDE_REQUEST_EXPIRED")
    return t("detailRideRequestExpired", "This Ride request has expired.");
  if (item.type === "RIDE_OFFER_PARTICIPATION_CHANGED")
    return t("detailRideOfferParticipationChanged", "A Ride booking changed.");
  if (item.type === "PITCH_GAME_SHARED")
    return t("detailPitchGameShared", "A member booked a game. See it in the group.");
  if (item.type === "PITCH_APPLICATION_APPROVED")
    return t("detailPitchApplicationApproved", "Your Pitch is approved and visible to players.");
  if (item.type === "PITCH_APPLICATION_REJECTED") {
    return t(
      "detailPitchApplicationRejected",
      "Your Pitch suggestion was not approved. It stays out of the public directory.",
    );
  }
  if (item.type === "PITCH_UPDATE_REJECTED") {
    return t(
      "detailPitchUpdateRejected",
      "Your Pitch update was not approved. Open Manage Pitch to read the reviewer's note.",
    );
  }
  if (item.type === "EVENT_RECONFIRMATION_REMINDER") {
    return t(
      "detailEventReconfirmationReminder",
      "Your game starts within 24 hours. Confirm you are still coming, or withdraw.",
    );
  }
  if (item.type === "EVENT_CANCELLED")
    return t("detailEventCancelled", "The organiser cancelled this game.");
  if (item.type === "EVENT_WAITLIST_PROMOTED") {
    return t(
      "detailEventWaitlistPromoted",
      "A place opened up and you moved off the waitlist. You are going.",
    );
  }
  if (item.type === "EVENT_INVITATION_RECEIVED")
    return t("detailEventInvitationReceived", "You were invited to play. Open it to answer.");
  if (item.type === "TEAM_GAME_GUEST_INVITED")
    return t(
      "detailTeamGameGuestInvited",
      "You were invited to join a Team match as a guest. Open it to answer.",
    );
  if (item.type === "TEAM_GAME_SCHEDULE_PROPOSED")
    return t(
      "detailTeamGameScheduleProposed",
      "The other Team proposed a time for your match. Open it to answer.",
    );
  if (item.type === "TEAM_GAME_CANCELLED")
    return t("detailTeamGameCancelled", "A Coach cancelled this Team match.");
  if (item.type === "TEAM_GAME_SCHEDULE_CONFIRMED")
    return t(
      "detailTeamGameScheduleConfirmed",
      "The Teams agreed a time for this match. Open it to see when and where.",
    );
  if (item.type === "TEAM_GAME_SCHEDULE_DECLINED")
    return t(
      "detailTeamGameScheduleDeclined",
      "The other Team declined your proposed time. Open the match to propose another.",
    );
  if (item.type === "TEAM_GAME_SQUAD_SELECTED")
    return t("detailTeamGameSquadSelected", "You are in the squad for this match.");
  if (item.type === "TEAM_GAME_SQUAD_REMOVED")
    return t("detailTeamGameSquadRemoved", "You are no longer in the squad for this match.");
  if (item.type === "TEAM_GAME_FORMATION_STARTER")
    return t(
      "detailTeamGameFormationStarter",
      "You are named in the starting lineup for this match.",
    );
  if (item.type === "TEAM_YELLOW_CARD_ISSUED")
    return t(
      "detailTeamYellowCardIssued",
      "A Team Coach gave you a yellow card. Open the Team to see it.",
    );
  if (item.type === "TEAM_RED_CARD_ISSUED")
    return t(
      "detailTeamRedCardIssued",
      "A Team red card was issued to you. You cannot use the Team Room until it ends.",
    );
  if (item.type === "TEAM_CARD_VOIDED")
    return t("detailTeamCardVoided", "A Team card on your record was voided.");
  if (item.type === "TEAM_PLAYER_ADDED")
    return t("detailTeamPlayerAdded", "You were added to this Team's roster.");
  if (item.type === "TEAM_ASSISTANT_ASSIGNED")
    return t(
      "detailTeamAssistantAssigned",
      "The Coach made you an Assistant. Open the Team to see your responsibilities.",
    );
  if (item.type === "TEAM_ASSISTANT_REVOKED")
    return t("detailTeamAssistantRevoked", "Your Assistant role on this Team has ended.");
  if (item.type === "TEAM_JOIN_REQUEST_RECEIVED")
    return t(
      "detailTeamJoinRequestReceived",
      "A player asked to join your Team. Open the Coach Control Room to answer.",
    );
  if (item.type === "TEAM_JOIN_REQUEST_ACCEPTED")
    return t(
      "detailTeamJoinRequestAccepted",
      "A Team accepted your request. You are on its roster.",
    );
  if (item.type === "TEAM_JOIN_REQUEST_DECLINED")
    return t("detailTeamJoinRequestDeclined", "A Team declined your request to join.");
  if (item.type === "TEAM_GAME_CHECK_IN_OPEN")
    return t(
      "detailTeamGameCheckInOpen",
      "Your match starts within the hour. Check in to confirm you are there.",
    );
  if (item.expiresAt)
    return t("until", "Until {{date}}", { date: new Date(item.expiresAt).toLocaleString() });
  if (item.type === "MODERATION_YELLOW_CARD") return t("firstStrike", "First strike");
  if (item.type === "MODERATION_SECOND_YELLOW_CARD") return t("secondStrike", "Second strike");
  if (item.type === "MODERATION_RED_CARD_BAN") return t("thirdStrike", "Third strike");
  return undefined;
}

export function NotificationCard({
  item,
  recovery,
  telegramRuntime,
  recoveryResolved,
  onSelect,
  onOpen,
  t,
}: {
  readonly item: UserNotificationItem;
  readonly recovery: PasswordRecoveryCodeResponse | undefined;
  readonly telegramRuntime: boolean;
  readonly recoveryResolved: boolean;
  readonly onSelect: () => void;
  readonly onOpen: () => void;
  readonly t: InboxText;
}) {
  const whistle = item.type === "DIRECT_USER_WHISTLE" || item.type === "RIDE_WHISTLE";
  const pitch = item.type.startsWith("PITCH_");
  const ride = item.type.startsWith("RIDE_") && !whistle;
  const unread = item.readAt === null;
  const details = whistle
    ? item.type === "RIDE_WHISTLE"
      ? t("rideRequest", "Ride request")
      : t("directConversation", "Direct conversation")
    : notificationDetail(item, recovery, telegramRuntime, recoveryResolved, t);
  const title = notificationTitle(item, t);
  const descriptionId = useId();
  const content = (
    <>
      <span className="hooma-notification-card-icon" aria-hidden="true">
        {whistle ? (
          <AccountMenuWhistleIcon />
        ) : pitch ? (
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <rect x="4" y="6" width="16" height="15" rx="2" />
            <path d="M8 3v6m8-6v6M4 11h16" />
          </svg>
        ) : ride ? (
          <svg aria-hidden="true" viewBox="0 0 24 24">
            <path d="M5 11 7 6h10l2 5m1 0H4a2 2 0 0 0-2 2v3h2m16 0h2v-3a2 2 0 0 0-2-2ZM6 16h12M6 16v2m12-2v2" />
            <circle cx="6.5" cy="14" r="1" />
            <circle cx="17.5" cy="14" r="1" />
          </svg>
        ) : (
          <AccountMenuShieldIcon />
        )}
      </span>
      <span className="hooma-notification-copy">
        <strong>{title}</strong>
        <span className="hooma-notification-meta" id={descriptionId}>
          {details ? <span>{details}</span> : null}
          <ActivityTime dateTime={item.createdAt} />
        </span>
      </span>
    </>
  );
  const rowIsOnlyAction = !whistle && !item.actionHref;
  return (
    <article className="hooma-notification-card" data-unread={unread ? "true" : "false"}>
      {rowIsOnlyAction ? (
        <button
          className="hooma-notification-item"
          type="button"
          onClick={onSelect}
          aria-label={unread ? t("titleUnread", "{{title}}, unread", { title }) : title}
          aria-describedby={descriptionId}
        >
          {content}
        </button>
      ) : (
        <div className="hooma-notification-item" aria-describedby={descriptionId}>
          {content}
        </div>
      )}
      {whistle || item.actionHref ? (
        <div className="hooma-notification-card-actions">
          {whistle ? (
            <button className="hooma-inbox-action" type="button" onClick={onOpen}>
              {t("openWhistle", "Open Whistle")}
            </button>
          ) : null}
          {item.actionHref ? (
            <button className="hooma-inbox-action" type="button" onClick={onSelect}>
              {item.type.startsWith("TEAM_CHALLENGE_") || item.type.startsWith("ARENA_")
                ? t("viewChallenge", "View challenge")
                : item.type === "RIDE_TRIP_REQUESTED" ||
                    item.type === "RIDE_RESPONSE_RECEIVED" ||
                    item.type === "RIDE_DRIVER_SELECTED"
                  ? t("viewRequest", "View request")
                  : item.type === "RIDE_RESPONSE_REJECTED" ||
                      item.type === "RIDE_REQUEST_FULFILLED" ||
                      item.type === "RIDE_REQUEST_CANCELLED" ||
                      item.type === "RIDE_REQUEST_EXPIRED"
                    ? t("myRides", "View My Rides")
                    : item.type === "RIDE_OFFER_PARTICIPATION_CHANGED"
                      ? t("myRides", "View My Rides")
                      : item.type === "TEAM_MEMBERSHIP_REMOVED"
                        ? t("viewTeams", "View Teams")
                        : item.type === "TEAM_OFFER_RECEIVED" ||
                            item.type.startsWith("TOURNAMENT_TEAM_INVIT")
                          ? t("viewInvitations", "View invitations")
                          : item.type === "PITCH_SLOT_AVAILABLE"
                            ? t("viewPitch", "View Pitch")
                            : item.type === "PITCH_APPLICATION_APPROVED"
                              ? t("viewPitch", "View Pitch")
                              : item.type === "PITCH_UPDATE_REJECTED"
                                ? t("managePitch", "Manage Pitch")
                                : item.type === "PITCH_GAME_SHARED"
                                  ? t("viewGroup", "View group")
                                  : item.type === "EVENT_RECONFIRMATION_REMINDER" ||
                                      item.type === "EVENT_CANCELLED" ||
                                      item.type === "EVENT_WAITLIST_PROMOTED" ||
                                      item.type === "EVENT_INVITATION_RECEIVED"
                                    ? t("viewGame", "View game")
                                    : item.type === "TEAM_GAME_GUEST_INVITED" ||
                                        item.type === "TEAM_GAME_SCHEDULE_PROPOSED" ||
                                        item.type === "TEAM_GAME_CANCELLED" ||
                                        item.type === "TEAM_GAME_SCHEDULE_CONFIRMED" ||
                                        item.type === "TEAM_GAME_SCHEDULE_DECLINED" ||
                                        item.type === "TEAM_GAME_SQUAD_SELECTED" ||
                                        item.type === "TEAM_GAME_SQUAD_REMOVED" ||
                                        item.type === "TEAM_GAME_FORMATION_STARTER"
                                      ? t("viewMatch", "View match")
                                      : item.type === "TEAM_PLAYER_ADDED" ||
                                          item.type === "TEAM_ASSISTANT_ASSIGNED" ||
                                          item.type === "TEAM_ASSISTANT_REVOKED" ||
                                          item.type === "TEAM_JOIN_REQUEST_RECEIVED" ||
                                          item.type === "TEAM_JOIN_REQUEST_ACCEPTED" ||
                                          item.type === "TEAM_JOIN_REQUEST_DECLINED" ||
                                          item.type === "TEAM_YELLOW_CARD_ISSUED" ||
                                          item.type === "TEAM_RED_CARD_ISSUED" ||
                                          item.type === "TEAM_CARD_VOIDED"
                                        ? t("viewTeam", "View Team")
                                        : item.type === "TEAM_GAME_CHECK_IN_OPEN"
                                          ? t("checkIn", "Check in")
                                          : t("viewBooking", "View booking")}
            </button>
          ) : null}
        </div>
      ) : null}
    </article>
  );
}
