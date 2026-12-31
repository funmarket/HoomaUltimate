import { z } from "zod";
import { footballFormatSchema } from "./football-format.js";
import { cashCurrencySchema } from "./money.js";
import { isIanaTimeZone } from "./time/iana-time-zone.js";

/** Number of started Play games returned in an organizer's shared history. */
export const PLAY_ORGANIZER_HISTORY_LIMIT = 10;

export const playDisplayFrequencySchema = z.enum(["CURRENT", "WEEKLY", "BIWEEKLY", "MONTHLY"]);
export type PlayDisplayFrequency = z.infer<typeof playDisplayFrequencySchema>;

export const playShareGroupKindSchema = z.enum(["HOOMA", "ATHLETES"]);
const playHoomaShare = z
  .object({ kind: z.literal("HOOMA"), targetId: z.string().trim().min(1).max(128) })
  .strict();
const playAthletesShare = z
  .object({ kind: z.literal("ATHLETES"), targetId: z.string().trim().min(1).max(128) })
  .strict();
/** One community placement: a HOOMA community or an Athletes community, never "everyone". */
export const playShareGroupSchema = z.discriminatedUnion("kind", [
  playHoomaShare,
  playAthletesShare,
]);
export const playShareAudienceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("EVERYONE") }).strict(),
  playHoomaShare,
  playAthletesShare,
]);
export type PlayShareGroup = z.infer<typeof playShareGroupSchema>;
const playShareTargetSchema = z.object({
  kind: playShareGroupKindSchema,
  id: z.string().min(1),
  name: z.string().min(1),
});
const groupPlayMatchSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  startsAt: z.string().datetime(),
  timezone: z.string().refine(isIanaTimeZone),
});
export const playShareTargetsResponseSchema = z.object({
  items: z.array(playShareTargetSchema),
});
export const groupPlayMatchesResponseSchema = z.object({
  items: z.array(groupPlayMatchSchema),
});
export const groupPlayReadViewSchema = z.literal("board").optional();

const groupPlayBoardMatchSchema = groupPlayMatchSchema
  .extend({
    venueLabel: z.string().nullable(),
    format: footballFormatSchema.nullable(),
    coverUrl: z.string().nullable(),
    availability: z.discriminatedUnion("kind", [
      z
        .object({ kind: z.literal("LIMITED"), remainingSeats: z.number().int().nonnegative() })
        .strict(),
      z.object({ kind: z.literal("UNCAPPED") }).strict(),
    ]),
    joinStatus: z.enum(["CAN_JOIN", "CAN_WAITLIST", "JOINED", "WAITLISTED", "UNAVAILABLE"]),
  })
  .strict();
export const groupPlayBoardResponseSchema = z
  .object({
    items: z.array(groupPlayBoardMatchSchema),
  })
  .strict();

export type PlayShareTarget = Readonly<z.infer<typeof playShareTargetSchema>>;
export type GroupPlayMatch = Readonly<z.infer<typeof groupPlayMatchSchema>>;
export type GroupPlayBoardMatch = Readonly<z.infer<typeof groupPlayBoardMatchSchema>>;

export const playPitchSurfaceSchema = z.enum([
  "NATURAL_GRASS",
  "HYBRID",
  "SYNTHETIC_TURF",
  "HARD_OR_INFORMAL",
  "OTHER",
]);

export const playPitchContributionSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("FREE") }).strict(),
    z
      .object({
        kind: z.literal("PAID"),
        amountMinor: z.number().int().positive().max(100_000_000).optional(),
        currency: cashCurrencySchema.optional(),
      })
      .strict(),
  ])
  .refine(
    (cost) =>
      cost.kind === "FREE" || (cost.amountMinor === undefined) === (cost.currency === undefined),
    { message: "Provide both the pitch contribution and its currency" },
  );

export type PlayPitchSurface = z.infer<typeof playPitchSurfaceSchema>;
export type PlayPitchContribution = z.infer<typeof playPitchContributionSchema>;
import { drivingDirectionsInputSchema, type DirectionsVenue } from "./geolocation.js";

export const eventDirectionsInputSchema = drivingDirectionsInputSchema;
export type EventDirectionsVenue = DirectionsVenue;

export const playRefereeUserSearchTextSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^@/, ""))
  .pipe(
    z
      .string()
      .min(2)
      .max(64)
      .regex(/[\p{L}\p{N}]/u)
      .refine((value) => !/[\p{Cc}]/u.test(value)),
  );

export const playRefereeUserSearchQuerySchema = z
  .object({
    query: playRefereeUserSearchTextSchema,
    communityId: z.string().trim().min(1).max(128).optional(),
    pitchBookingId: z.string().trim().min(1).max(128).optional(),
    eventId: z.string().trim().min(1).max(128).optional(),
  })
  .strict()
  .refine(
    ({ eventId, communityId, pitchBookingId }) => !eventId || !(communityId || pitchBookingId),
    {
      message: "Choose either an existing event or a Play creation scope",
    },
  );

export type PlayRefereeUserSearchScope = Pick<
  z.infer<typeof playRefereeUserSearchQuerySchema>,
  "communityId" | "pitchBookingId" | "eventId"
>;

export const WATCH_CULTURAL_POSTER_RECONCILE_TOPIC = "event.watch-cultural-poster.reconcile";
export const WATCH_MATCH_LOGO_RECONCILE_TOPIC = "event.watch-match-logo.reconcile";
/** One due reconfirmation reminder for one confirmed player of one Play game. */
export const EVENT_RECONFIRMATION_REMINDER_TOPIC = "event.reconfirmation.reminder-due";

export const eventReconfirmationReminderPayloadSchema = z
  .object({ eventId: z.string().trim().min(1), userId: z.string().trim().min(1) })
  .strict();

/** Organiser-initiated cancellation of a Play/Watch event: one notice per joined player. */
export const EVENT_CANCELLED_NOTIFY_TOPIC = "event.cancelled.notify";
/** A waitlisted player moved onto the confirmed list; one row per promotion episode. */
export const EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC = "event.waitlist-promoted.notify";
/** A new or re-opened Event invitation; one row per invitation episode. */
export const EVENT_INVITATION_NOTIFY_TOPIC = "event.invitation.notify";

export const eventCancelledNotifyPayloadSchema = z
  .object({ eventId: z.string().trim().min(1) })
  .strict();
export const eventWaitlistPromotedNotifyPayloadSchema = z
  .object({ eventId: z.string().trim().min(1), userId: z.string().trim().min(1) })
  .strict();
export const eventInvitationNotifyPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1),
    userId: z.string().trim().min(1),
    invitedByUserId: z.string().trim().min(1),
  })
  .strict();

export const watchMatchLogoCleanupPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1),
    slot: z.enum(["teamOne", "teamTwo"]),
    mediaId: z.string().trim().min(1),
    objectKey: z.string().trim().min(1),
  })
  .strict();

export const watchCulturalPosterCleanupPayloadSchema = z
  .object({
    eventId: z.string().trim().min(1),
    mediaId: z.string().trim().min(1),
    objectKey: z.string().trim().min(1),
  })
  .strict();

export type PublicEventStatus = "PUBLISHED" | "CANCELLED" | "COMPLETED";

export type PublicEventPublisherAuthority = "VERIFIED_PLACE_OWNER" | "COMMUNITY_PUBLISHER" | null;
export type PublicPlayEventVisibility = "OPEN" | "PRIVATE";

export type PublicEventPlace = {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly address: string;
  readonly city: string | null;
  readonly houma: string | null;
  readonly imageUrl: string | null;
  readonly category: string | null;
};

export type PublicEventPlayDetails = {
  readonly eventId: string;
  readonly pitchType: string;
  readonly displayFrequency?: PlayDisplayFrequency | null;
  readonly venueCity?: string | null;
  readonly venueCountryCode?: string | null;
  readonly pitchSurface?: PlayPitchSurface | null;
  readonly pitchContribution?: PlayPitchContribution | null;
  readonly skillLevel: string;
  readonly format: string;
  readonly visibility: PublicPlayEventVisibility;
  readonly reconfirmationEnabled: boolean;
};

export type PublicWatchMatchDetails = {
  readonly eventId: string;
  readonly kind: "MATCH";
  readonly teamOneName: string;
  readonly teamOneLogoUrl: string | null;
  readonly teamTwoName: string;
  readonly teamTwoLogoUrl: string | null;
};

export type PublicWatchCulturalDetails = {
  readonly kind: "CULTURAL";
  readonly culturalCategory:
    "MUSIC" | "CONCERT" | "COMEDY" | "ART" | "SCREENING" | "FOOD" | "COMMUNITY" | "OTHER";
  readonly imageUrl: string | null;
};

export type PlayMatchCreator = {
  readonly playGamesOrganized?: number | undefined;
  readonly username: string;
  readonly displayName: string;
  readonly photoUrl: string | null;
};

/** Where a public game sits on the map; approximate means its area or city, not the pitch. */
export type PlayMapLocation = {
  readonly latitude: number;
  readonly longitude: number;
  readonly approximate: boolean;
};

export type OpenPlayCalendar = {
  readonly items: ReadonlyArray<{
    readonly startsAt: string;
    readonly format: NonNullable<PublicEventPlayDetails["format"]> | null;
    readonly community: { readonly id: string; readonly name: string } | null;
  }>;
  readonly truncated: boolean;
};

export type PublicEvent = {
  /** Present only on the open-matches list when asked for with `location=1`, for games that have a point. */
  readonly mapLocation?: PlayMapLocation | undefined;
  /** Present only on the open-matches list when asked for with `organiser=1`. */
  readonly organiser?: PlayMatchCreator | undefined;
  /** Present only on the authorized Play match detail, never on public shares. */
  readonly creator?: PlayMatchCreator | null;
  /** Exact pin of an Other location Play game; present only on the signed-in Play read. */
  readonly venuePin?: { readonly latitude: number; readonly longitude: number } | null;
  readonly id: string;
  readonly communityId: string | null;
  readonly placeId: string | null;
  readonly type: "PLAY" | "WATCH";
  readonly status: PublicEventStatus;
  readonly title: string;
  readonly description: string | null;
  readonly startsAt: string;
  readonly endsAt: string | null;
  readonly timezone: string;
  readonly venueName: string | null;
  readonly address: string | null;
  readonly capacity: number | null;
  readonly waitlistEnabled: boolean;
  readonly entryFeeMinor: string;
  readonly currency: string;
  readonly community: {
    readonly id: string;
    readonly name: string;
    readonly slug: string;
  } | null;
  readonly place: PublicEventPlace | null;
  readonly publisherAuthority: PublicEventPublisherAuthority;
  readonly playDetails: PublicEventPlayDetails | null;
  readonly watchDetails: PublicWatchMatchDetails | PublicWatchCulturalDetails | null;
  readonly _count: { readonly rsvps: number; readonly checkIns: number };
};

export type PublicEventPage = {
  readonly items: PublicEvent[];
  readonly nextCursor: string | null;
};

/** Created once for the sharer; the raw token is never stored (only its hash). */
export const eventShareCreatedSchema = z
  .object({
    token: z.string().min(32).max(64),
    path: z.string().startsWith("/events/shared/"),
  })
  .strict();
export type EventShareCreated = z.infer<typeof eventShareCreatedSchema>;

export const eventShareStatusSchema = z.object({ active: z.boolean() }).strict();
export type EventShareStatus = z.infer<typeof eventShareStatusSchema>;

/**
 * What the holder of a game link may see. It excludes the roster, the organiser, fees, the exact
 * address and, for an invite-only game, the game id, so opening the link never grants access.
 */
export const eventSharedGameSchema = z
  .object({
    title: z.string(),
    status: z.enum(["PUBLISHED", "CANCELLED", "COMPLETED"]),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }).nullable(),
    timeZone: z.string(),
    placeName: z.string().nullable(),
    city: z.string().nullable(),
    format: z.string(),
    skillLevel: z.string(),
    inviteOnly: z.boolean(),
    spotsLeft: z.number().int().nullable(),
    canJoin: z.boolean(),
    /** Present only for an open game; joining still follows the normal sign-in and RSVP rules. */
    eventId: z.string().nullable(),
  })
  .strict();
export type EventSharedGame = z.infer<typeof eventSharedGameSchema>;
