import { z } from "zod";
import { moderationNotificationTypeSchema } from "./moderation-notification.js";

export const legacyNotificationInboxView = "1";
export const notificationInboxViewSchema = z.string().regex(/^[1-9][0-9]{0,2}$/);
export const notificationInboxViewQuerySchema = z.object({
  view: notificationInboxViewSchema.optional(),
});

export const notificationListQuerySchema = notificationInboxViewQuerySchema.extend({
  category: z
    .enum([
      "whistle",
      "rides",
      "bookings",
      "arena",
      "teams",
      "games",
      "tournaments",
      "moderation",
      "security",
    ])
    .optional(),
  unread: z.enum(["true", "false"]).optional(),
  cursor: z.string().min(1).max(512).optional(),
});

export type NotificationListQuery = z.infer<typeof notificationListQuerySchema>;

const moderationType = moderationNotificationTypeSchema.enum;

export const TEAM_OFFER_NOTIFICATION_TOPIC = "team.offer.notification.requested";
export const teamOfferNotificationTypes = [
  "TEAM_OFFER_RECEIVED",
  "TEAM_OFFER_ACCEPTED",
  "TEAM_OFFER_DECLINED",
] as const;
const teamOfferInboxHref = "/profile";
const teamOfferNotificationTypeSchema = z.enum(teamOfferNotificationTypes);
export const teamOfferNotificationSchema = z.object({
  type: teamOfferNotificationTypeSchema,
  offerId: z.string().min(1),
  recipientUserId: z.string().min(1),
  actorUserId: z.string().min(1),
  occurredAt: z.string().datetime(),
});
export type TeamOfferNotification = z.infer<typeof teamOfferNotificationSchema>;

/** Lifecycle notices are emitted by Ride in the same transaction as each transition. */
export const RIDE_LIFECYCLE_NOTIFICATION_TOPIC = "ride.lifecycle.notification.requested";
export const rideLifecycleNotificationTypes = [
  "RIDE_RESPONSE_RECEIVED",
  "RIDE_DRIVER_SELECTED",
  "RIDE_RESPONSE_REJECTED",
  "RIDE_REQUEST_FULFILLED",
  "RIDE_REQUEST_CANCELLED",
  "RIDE_REQUEST_EXPIRED",
  "RIDE_OFFER_PARTICIPATION_CHANGED",
] as const;
/** A passenger asked this driver, and only this driver, for a Ride. */
export const rideTripNotificationTypes = ["RIDE_TRIP_REQUESTED"] as const;
export const rideLifecycleNotificationTypeSchema = z.enum([
  ...rideLifecycleNotificationTypes,
  ...rideTripNotificationTypes,
]);
export const rideLifecycleNotificationSchema = z
  .object({
    type: rideLifecycleNotificationTypeSchema,
    contextType: z.enum(["RIDE", "RIDE_REQUEST_RESPONSE"]),
    contextId: z.string().min(1),
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1).nullable(),
    // Stable identity of this exact Ride state transition; a reusable participation ID is insufficient.
    transitionId: z.string().min(1),
    responseId: z.string().min(1).optional(),
    participationId: z.string().min(1).optional(),
    attemptNumber: z.number().int().positive().optional(),
    occurredAt: z.string().datetime(),
  })
  .strict()
  .superRefine((event, context) => {
    if (
      ["RIDE_RESPONSE_RECEIVED", "RIDE_DRIVER_SELECTED", "RIDE_RESPONSE_REJECTED"].includes(
        event.type,
      ) &&
      (!event.responseId || event.contextType !== "RIDE_REQUEST_RESPONSE")
    ) {
      context.addIssue({ code: "custom", path: ["responseId"], message: "Response is required" });
    }
    if (
      event.type === "RIDE_OFFER_PARTICIPATION_CHANGED" &&
      (!event.participationId || !event.attemptNumber || event.contextType !== "RIDE")
    ) {
      context.addIssue({
        code: "custom",
        path: ["participationId"],
        message: "Offer participation attempt is required",
      });
    }
    if (
      [
        "RIDE_TRIP_REQUESTED",
        "RIDE_REQUEST_FULFILLED",
        "RIDE_REQUEST_CANCELLED",
        "RIDE_REQUEST_EXPIRED",
      ].includes(event.type) &&
      event.contextType !== "RIDE_REQUEST_RESPONSE"
    ) {
      context.addIssue({
        code: "custom",
        path: ["contextType"],
        message: "Request context required",
      });
    }
    if (
      event.type === "RIDE_REQUEST_EXPIRED"
        ? event.actorUserId !== null
        : event.type !== "RIDE_OFFER_PARTICIPATION_CHANGED" && event.actorUserId === null
    ) {
      context.addIssue({
        code: "custom",
        path: ["actorUserId"],
        message: "Invalid transition actor",
      });
    }
    if (
      event.type !== "RIDE_OFFER_PARTICIPATION_CHANGED" &&
      (event.participationId !== undefined || event.attemptNumber !== undefined)
    ) {
      context.addIssue({
        code: "custom",
        path: ["participationId"],
        message: "Unexpected attempt",
      });
    }
    if (
      !["RIDE_RESPONSE_RECEIVED", "RIDE_DRIVER_SELECTED", "RIDE_RESPONSE_REJECTED"].includes(
        event.type,
      ) &&
      event.responseId !== undefined
    ) {
      context.addIssue({ code: "custom", path: ["responseId"], message: "Unexpected response" });
    }
  });
export type RideLifecycleNotification = z.infer<typeof rideLifecycleNotificationSchema>;

export const TEAM_GAME_NOTIFICATION_TOPIC = "team.game.notification.requested";
export const teamGameNotificationTypes = [
  "TEAM_GAME_GUEST_INVITED",
  "TEAM_GAME_SCHEDULE_PROPOSED",
  "TEAM_GAME_CANCELLED",
] as const;
/** Added in inbox view 10; released views above stay fixed. */
export const teamGameOutcomeNotificationTypes = [
  "TEAM_GAME_SCHEDULE_CONFIRMED",
  "TEAM_GAME_SCHEDULE_DECLINED",
  "TEAM_GAME_SQUAD_SELECTED",
  "TEAM_GAME_SQUAD_REMOVED",
] as const;
/** Added in inbox view 13. The one player newly named a starter in a published lineup. */
export const teamGameLineupNotificationTypes = ["TEAM_GAME_FORMATION_STARTER"] as const;
/** One row per trigger; the Worker resolves recipients and re-checks the state at delivery time. */
export const teamGameNotificationSchema = z
  .object({
    type: z.enum([
      ...teamGameNotificationTypes,
      ...teamGameOutcomeNotificationTypes,
      ...teamGameLineupNotificationTypes,
    ]),
    gameId: z.string().min(1),
    /** Guest invite id or schedule proposal id; absent for a cancellation. */
    referenceId: z.string().min(1).optional(),
    /** The one player a squad notice is about; absent for notices that fan out to a side. */
    recipientUserId: z.string().min(1).optional(),
    actorUserId: z.string().min(1),
    occurredAt: z.string().datetime(),
  })
  .strict();
export type TeamGameNotification = z.infer<typeof teamGameNotificationSchema>;

/** System reminder, not an actor action: the Worker queues one row per squad member not yet checked in. */
export const TEAM_GAME_CHECK_IN_REMINDER_TOPIC = "team.game.check-in.reminder-due";
export const teamGameReminderNotificationTypes = ["TEAM_GAME_CHECK_IN_OPEN"] as const;
export const teamGameCheckInReminderSchema = z
  .object({ gameId: z.string().min(1), userId: z.string().min(1) })
  .strict();

export const TEAM_ACTIVITY_NOTIFICATION_TOPIC = "team.activity.notification.requested";
export const teamActivityNotificationTypes = [
  "TEAM_CHALLENGE_RECEIVED",
  "TEAM_CHALLENGE_ACCEPTED",
  "TEAM_CHALLENGE_DECLINED",
  "TEAM_MEMBERSHIP_REMOVED",
] as const;
/** Added in inbox view 10; released views above stay fixed. */
export const teamRosterNotificationTypes = [
  "TEAM_PLAYER_ADDED",
  "TEAM_ASSISTANT_ASSIGNED",
  "TEAM_ASSISTANT_REVOKED",
] as const;
/**
 * Added in inbox view 11. A request notice carries the Team as referenceId: the requester is the
 * actor of RECEIVED (the Worker finds the pending request by that pair) and the recipient of the
 * outcome notices.
 */
export const teamJoinRequestNotificationTypes = [
  "TEAM_JOIN_REQUEST_RECEIVED",
  "TEAM_JOIN_REQUEST_ACCEPTED",
  "TEAM_JOIN_REQUEST_DECLINED",
] as const;
/**
 * Added in inbox view 13. Team discipline cards are Team-scoped; the notice goes to the carded
 * player only, names the Team as referenceId and never carries the card's reason.
 */
export const teamDisciplineNotificationTypes = [
  "TEAM_YELLOW_CARD_ISSUED",
  "TEAM_RED_CARD_ISSUED",
  "TEAM_CARD_VOIDED",
] as const;
export const teamActivityNotificationSchema = z
  .object({
    type: z.enum([
      ...teamActivityNotificationTypes,
      ...teamRosterNotificationTypes,
      ...teamJoinRequestNotificationTypes,
      ...teamDisciplineNotificationTypes,
    ]),
    referenceId: z.string().min(1),
    actorUserId: z.string().min(1),
    recipientUserId: z.string().min(1).optional(),
    // The exact discipline card a card notice is about.
    cardId: z.string().min(1).optional(),
    occurredAt: z.string().datetime(),
  })
  .strict();
export type TeamActivityNotification = z.infer<typeof teamActivityNotificationSchema>;

/** Tells the Arena members of a sport that a public challenge has gone live. */
export const ARENA_LIVE_NOTIFICATION_TOPIC = "arena.live.notification.requested";
export const arenaLiveNotificationTypes = ["ARENA_CHALLENGE_LIVE"] as const;
export const arenaLiveNotificationSchema = z.object({ challengeId: z.string().min(1) }).strict();

export const ARENA_CHALLENGE_NOTIFICATION_TOPIC = "arena.challenge.notification.requested";
export const arenaChallengeNotificationTypes = [
  "ARENA_CHALLENGE_RECEIVED",
  "ARENA_CHALLENGE_ACCEPTED",
  "ARENA_CHALLENGE_DECLINED",
  "ARENA_CHALLENGE_CANCELLED",
  "ARENA_CHALLENGE_EXPIRED",
  "ARENA_RESULT_PROPOSED",
  "ARENA_RESULT_CONFIRMED",
  "ARENA_RESULT_DISPUTED",
] as const;
/** Added in inbox view 18; released views above stay fixed. */
export const arenaOutcomeNotificationTypes = [
  "ARENA_SETTLE_PROPOSED",
  "ARENA_NO_RESULT",
  "ARENA_TIME_PROPOSED",
  "ARENA_TIME_CHANGED",
] as const;
/** Added in inbox view 19: a challenge posted without an opponent finds one. */
export const arenaOpenNotificationTypes = ["ARENA_OPEN_TAKEN", "ARENA_OPEN_CHOSEN"] as const;
export const arenaChallengeNotificationSchema = z
  .object({
    type: z.enum([
      ...arenaChallengeNotificationTypes,
      ...arenaOutcomeNotificationTypes,
      "ARENA_OPEN_CHOSEN",
    ]),
    challengeId: z.string().min(1),
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1).nullable(),
    occurredAt: z.string().datetime(),
  })
  .strict();
export type ArenaChallengeNotification = z.infer<typeof arenaChallengeNotificationSchema>;

/** Tells an athlete that somebody wants the challenge they posted. */
export const ARENA_OPEN_NOTIFICATION_TOPIC = "arena.open.notification.requested";
export const arenaOpenNotificationSchema = z
  .object({
    openChallengeId: z.string().min(1),
    takerUserId: z.string().min(1),
    occurredAt: z.string().datetime(),
  })
  .strict();

// Keep previously released views fixed. Append a view for new notification types.
export const TOURNAMENT_INVITATION_NOTIFICATION_TOPIC =
  "tournament.invitation.notification.requested";
export const tournamentInvitationNotificationTypes = [
  "TOURNAMENT_TEAM_INVITED",
  "TOURNAMENT_TEAM_INVITE_ACCEPTED",
  "TOURNAMENT_TEAM_INVITE_DECLINED",
] as const;
const tournamentInvitationNotificationTypeSchema = z.enum(tournamentInvitationNotificationTypes);
export const tournamentInvitationNotificationSchema = z
  .object({
    type: tournamentInvitationNotificationTypeSchema,
    tournamentId: z.string().min(1),
    entryId: z.string().min(1),
    revision: z.number().int().positive(),
    actorUserId: z.string().min(1),
    occurredAt: z.string().datetime(),
  })
  .strict();
export type TournamentInvitationNotification = z.infer<
  typeof tournamentInvitationNotificationSchema
>;

export const venueBookingNotificationTypes = [
  "VENUE_BOOKING_REQUESTED",
  "VENUE_BOOKING_UPDATED",
  "VENUE_BOOKING_WHISTLE",
  "VENUE_OPEN_MATCH_UPDATED",
  "VENUE_HOST_REQUESTED",
  "VENUE_HOST_DECIDED",
  "VENUE_OPEN_MATCH_INVITED",
] as const;

const notificationTypesByView = [
  [
    "DIRECT_USER_WHISTLE",
    "RIDE_WHISTLE",
    moderationType.MODERATION_YELLOW_CARD,
    moderationType.MODERATION_SECOND_YELLOW_CARD,
    moderationType.MODERATION_RED_CARD_BAN,
    moderationType.MODERATION_TEMPORARY_BAN,
    moderationType.MODERATION_READ_ONLY,
    moderationType.MODERATION_ACCOUNT_DISABLED,
    moderationType.MODERATION_SANCTION_CLEARED,
    "PASSWORD_RECOVERY",
    "PITCH_BOOKING_CREATED",
    "PITCH_BOOKING_CANCELLED",
    "PITCH_BOOKING_PAYMENT_CONFIRMED",
    "PITCH_SLOT_AVAILABLE",
  ],
  [
    "PITCH_BOOKING_CONFIRMED",
    "PITCH_BOOKING_NO_SHOW",
    "EVENT_CANCELLED_PITCH_BOOKING",
    "PITCH_GAME_SHARED",
  ],
  teamOfferNotificationTypes,
  ["EVENT_RECONFIRMATION_REMINDER"],
  ["EVENT_CANCELLED", "EVENT_WAITLIST_PROMOTED", "EVENT_INVITATION_RECEIVED"],
  teamGameNotificationTypes,
  teamGameReminderNotificationTypes,
  teamActivityNotificationTypes,
  ["PITCH_APPLICATION_APPROVED", "PITCH_APPLICATION_REJECTED", "PITCH_UPDATE_REJECTED"],
  [...teamGameOutcomeNotificationTypes, ...teamRosterNotificationTypes],
  teamJoinRequestNotificationTypes,
  [...teamDisciplineNotificationTypes, ...teamGameLineupNotificationTypes],
  arenaChallengeNotificationTypes,
  rideLifecycleNotificationTypes,
  tournamentInvitationNotificationTypes,
  rideTripNotificationTypes,
  arenaLiveNotificationTypes,
  arenaOutcomeNotificationTypes,
  arenaOpenNotificationTypes,
  venueBookingNotificationTypes,
] as const;

/**
 * Every notification type delivered in the TEAM context: the one list the inbox reads, so a new
 * Team notice cannot be written yet stay invisible to its recipient.
 */
export const teamContextNotificationTypes = [
  ...teamOfferNotificationTypes,
  ...teamGameNotificationTypes,
  ...teamGameOutcomeNotificationTypes,
  ...teamGameLineupNotificationTypes,
  ...teamGameReminderNotificationTypes,
  ...teamActivityNotificationTypes,
  ...teamRosterNotificationTypes,
  ...teamJoinRequestNotificationTypes,
  ...teamDisciplineNotificationTypes,
] as const;

export const arenaContextNotificationTypes = [
  ...arenaChallengeNotificationTypes,
  ...arenaLiveNotificationTypes,
  ...arenaOutcomeNotificationTypes,
  ...arenaOpenNotificationTypes,
] as const;

export const notificationInboxClientView = String(notificationTypesByView.length);

export const userNotificationTypeSchema = z.enum(notificationTypesByView.flat());

export function notificationTypesForView(view = legacyNotificationInboxView) {
  return notificationTypesByView.slice(0, Number(view)).flat();
}

export const userNotificationContextSchema = z.enum([
  "COMMUNITY",
  "EVENT",
  "ATHLETES",
  "TEAM",
  "RIDE",
  "RIDE_REQUEST_RESPONSE",
  "ULTRAS",
  "USER_DIRECT",
  "PITCH_BOOKING",
  "VENUE_BOOKING",
  "VENUE_LISTING",
  "PITCH_AVAILABILITY",
  "PITCH_APPLICATION",
  "ARENA",
  "TOURNAMENT",
]);

export type UserNotificationType = z.infer<typeof userNotificationTypeSchema>;
export type UserNotificationContextType = z.infer<typeof userNotificationContextSchema>;

type NotificationDestination = {
  readonly context: UserNotificationContextType;
  readonly prefix: string;
};

function notificationDestinations(type: UserNotificationType): readonly NotificationDestination[] {
  switch (type) {
    case "RIDE_TRIP_REQUESTED":
    case "RIDE_RESPONSE_RECEIVED":
    case "RIDE_DRIVER_SELECTED":
    case "RIDE_RESPONSE_REJECTED":
    case "RIDE_REQUEST_FULFILLED":
    case "RIDE_REQUEST_CANCELLED":
    case "RIDE_REQUEST_EXPIRED":
      return [{ context: "RIDE_REQUEST_RESPONSE", prefix: "/rides/requests/" }];
    case "RIDE_OFFER_PARTICIPATION_CHANGED":
      return [{ context: "RIDE", prefix: "/rides/offers/" }];
    case "PITCH_BOOKING_CREATED":
    case "PITCH_BOOKING_CANCELLED":
    case "PITCH_BOOKING_PAYMENT_CONFIRMED":
    case "PITCH_BOOKING_CONFIRMED":
    case "PITCH_BOOKING_NO_SHOW":
      return [{ context: "PITCH_BOOKING", prefix: "/pitch/bookings/" }];
    case "VENUE_BOOKING_REQUESTED":
    case "VENUE_BOOKING_UPDATED":
    case "VENUE_BOOKING_WHISTLE":
      return [{ context: "VENUE_BOOKING", prefix: "/athletes/venues/mine?booking=" }];
    case "VENUE_OPEN_MATCH_INVITED":
    case "VENUE_OPEN_MATCH_UPDATED":
      // A joined player is not a party to the private booking; they open their own match card.
      return [{ context: "VENUE_BOOKING", prefix: "/athletes/venues/mine?match=" }];
    case "VENUE_HOST_REQUESTED":
      return [{ context: "VENUE_LISTING", prefix: "/athletes/venues/mine?hosting=" }];
    case "VENUE_HOST_DECIDED":
      return [{ context: "VENUE_LISTING", prefix: "/athletes/venues/mine?listing=" }];
    case "PITCH_SLOT_AVAILABLE":
      return [{ context: "PITCH_AVAILABILITY", prefix: "/pitch/" }];
    case "PITCH_APPLICATION_APPROVED":
      return [{ context: "PITCH_APPLICATION", prefix: "/pitch/" }];
    case "PITCH_UPDATE_REJECTED":
      return [{ context: "PITCH_APPLICATION", prefix: "/pitch/manage?placeId=" }];
    case "PITCH_APPLICATION_REJECTED":
      // The suggester is not a verified owner, so there is no management page to open.
      return [];
    case "EVENT_CANCELLED_PITCH_BOOKING":
    case "EVENT_RECONFIRMATION_REMINDER":
    case "EVENT_CANCELLED":
    case "EVENT_WAITLIST_PROMOTED":
    case "EVENT_INVITATION_RECEIVED":
      return [{ context: "EVENT", prefix: "/events/" }];
    case "TEAM_GAME_GUEST_INVITED":
    case "TEAM_GAME_SCHEDULE_PROPOSED":
    case "TEAM_GAME_CANCELLED":
    case "TEAM_GAME_SCHEDULE_CONFIRMED":
    case "TEAM_GAME_SCHEDULE_DECLINED":
    case "TEAM_GAME_SQUAD_SELECTED":
    case "TEAM_GAME_SQUAD_REMOVED":
    case "TEAM_GAME_CHECK_IN_OPEN":
    case "TEAM_GAME_FORMATION_STARTER":
      return [{ context: "TEAM", prefix: "/teams/games/" }];
    case "TEAM_CHALLENGE_RECEIVED":
    case "TEAM_CHALLENGE_ACCEPTED":
    case "TEAM_CHALLENGE_DECLINED":
      return [{ context: "TEAM", prefix: "/teams/challenges/" }];
    case "ARENA_CHALLENGE_RECEIVED":
    case "ARENA_CHALLENGE_ACCEPTED":
    case "ARENA_CHALLENGE_DECLINED":
    case "ARENA_CHALLENGE_CANCELLED":
    case "ARENA_CHALLENGE_EXPIRED":
    case "ARENA_RESULT_PROPOSED":
    case "ARENA_RESULT_CONFIRMED":
    case "ARENA_RESULT_DISPUTED":
    case "ARENA_SETTLE_PROPOSED":
    case "ARENA_TIME_PROPOSED":
    case "ARENA_TIME_CHANGED":
    case "ARENA_NO_RESULT":
    case "ARENA_OPEN_CHOSEN":
      return [{ context: "ARENA", prefix: "/arena/challenges/" }];
    case "ARENA_OPEN_TAKEN":
      return [{ context: "ARENA", prefix: "/arena/open/" }];
    case "ARENA_CHALLENGE_LIVE":
      return [{ context: "ARENA", prefix: "/arena/live/" }];
    case "TEAM_PLAYER_ADDED":
    case "TEAM_ASSISTANT_ASSIGNED":
    case "TEAM_ASSISTANT_REVOKED":
    case "TEAM_JOIN_REQUEST_RECEIVED":
    case "TEAM_JOIN_REQUEST_ACCEPTED":
    case "TEAM_JOIN_REQUEST_DECLINED":
    case "TEAM_YELLOW_CARD_ISSUED":
    case "TEAM_RED_CARD_ISSUED":
    case "TEAM_CARD_VOIDED":
      return [{ context: "TEAM", prefix: "/teams/" }];
    case "PITCH_GAME_SHARED":
      return [
        { context: "COMMUNITY", prefix: "/hooma/" },
        { context: "TEAM", prefix: "/teams/" },
        { context: "ATHLETES", prefix: "/athletes/" },
      ];
    default:
      return [];
  }
}

function isDestinationId(id: string) {
  return id.length > 0 && !/[^A-Za-z0-9_-]/.test(id);
}

export function notificationActionHref(
  type: UserNotificationType,
  context: UserNotificationContextType,
  id: string,
): string | null {
  if (tournamentInvitationNotificationTypeSchema.safeParse(type).success) {
    const [tournamentId, entryId, ...extra] = id.split(":");
    return context === "TOURNAMENT" &&
      tournamentId &&
      entryId &&
      !extra.length &&
      isDestinationId(tournamentId) &&
      isDestinationId(entryId)
      ? `/tournaments/${tournamentId}?entry=${entryId}`
      : null;
  }
  if (
    type === "RIDE_RESPONSE_REJECTED" ||
    type === "RIDE_REQUEST_FULFILLED" ||
    type === "RIDE_REQUEST_CANCELLED" ||
    type === "RIDE_REQUEST_EXPIRED" ||
    type === "RIDE_OFFER_PARTICIPATION_CHANGED"
  ) {
    const expectedContext =
      type === "RIDE_OFFER_PARTICIPATION_CHANGED" ? "RIDE" : "RIDE_REQUEST_RESPONSE";
    return context === expectedContext ? "/rides/mine" : null;
  }
  if (type === "TEAM_MEMBERSHIP_REMOVED") return context === "TEAM" ? "/teams" : null;
  if (type === "TEAM_OFFER_RECEIVED") return context === "TEAM" ? teamOfferInboxHref : null;
  const destination = notificationDestinations(type).find(
    (candidate) => candidate.context === context,
  );
  if (!destination || !isDestinationId(id)) return null;
  return destination.prefix + id;
}

const idSchema = z.string().min(1);
const dateSchema = z.string().datetime();

export const userNotificationItemSchema = z
  .object({
    id: idSchema,
    type: userNotificationTypeSchema,
    recipientUserId: idSchema.optional(),
    actorUserId: idSchema.nullable().default(null),
    contextType: userNotificationContextSchema.optional(),
    contextId: idSchema.optional(),
    sanctionId: idSchema.nullable().optional(),
    actionHref: z.string().nullable().default(null),
    strikeNumber: z.number().int().positive().nullable().default(null),
    expiresAt: dateSchema.nullable().default(null),
    createdAt: dateSchema,
    readAt: dateSchema.nullable(),
  })
  .refine((item) => {
    if (
      (item.type === "DIRECT_USER_WHISTLE" || item.type === "RIDE_WHISTLE") &&
      item.contextId !== undefined
    )
      return false;
    if (teamOfferNotificationTypeSchema.safeParse(item.type).success) {
      return (
        item.contextId === undefined &&
        item.contextType === "TEAM" &&
        (item.actionHref === null ||
          (item.type === "TEAM_OFFER_RECEIVED" && item.actionHref === teamOfferInboxHref))
      );
    }
    if (item.type === "TEAM_MEMBERSHIP_REMOVED") {
      return (
        item.contextType === "TEAM" && (item.actionHref === null || item.actionHref === "/teams")
      );
    }
    if (
      item.type === "RIDE_RESPONSE_REJECTED" ||
      item.type === "RIDE_REQUEST_FULFILLED" ||
      item.type === "RIDE_REQUEST_CANCELLED" ||
      item.type === "RIDE_REQUEST_EXPIRED" ||
      item.type === "RIDE_OFFER_PARTICIPATION_CHANGED"
    ) {
      const expectedContext =
        item.type === "RIDE_OFFER_PARTICIPATION_CHANGED" ? "RIDE" : "RIDE_REQUEST_RESPONSE";
      return (
        item.contextType === expectedContext &&
        (item.actionHref === null || item.actionHref === "/rides/mine")
      );
    }
    if (tournamentInvitationNotificationTypeSchema.safeParse(item.type).success) {
      return (
        item.contextType === "TOURNAMENT" &&
        Boolean(item.contextId) &&
        item.actionHref === notificationActionHref(item.type, "TOURNAMENT", item.contextId!) &&
        item.actionHref !== null
      );
    }
    if (item.actionHref === null) return true;
    const destination = notificationDestinations(item.type).find(
      (candidate) =>
        item.actionHref!.startsWith(candidate.prefix) &&
        (item.contextType === undefined || item.contextType === candidate.context),
    );
    if (!destination) return false;
    const id = item.actionHref.slice(destination.prefix.length);
    return isDestinationId(id) && (item.contextId === undefined || item.contextId === id);
  }, "Invalid notification destination or private context");

const unreadCountSchema = z.number().int().nonnegative();

export const userNotificationPageSchema = z.object({
  unreadCount: unreadCountSchema,
  items: z.array(userNotificationItemSchema),
  nextCursor: z.string().min(1).max(512).optional(),
});

export const notificationReadSchema = z.object({ ok: z.literal(true) });
export const notificationReadAllSchema = z.object({ unreadCount: unreadCountSchema });

export type UserNotificationItem = Readonly<z.infer<typeof userNotificationItemSchema>>;
export type UserNotificationPage = Readonly<
  Omit<z.infer<typeof userNotificationPageSchema>, "items"> & {
    items: readonly UserNotificationItem[];
  }
>;
