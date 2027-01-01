import { canonicalUserPhotoUrlSchema } from "./user-photo.js";
import { z } from "zod";
import { countryCodeSchema } from "./countries.js";
import { homeLocationSchema } from "./home-location.js";
export {
  homeLocationSchema,
  telegramAccountSetupSchema,
  type HomeLocation,
} from "./home-location.js";
import { manualVenueGeography } from "./venue-geography.js";
export { venueCitySchema } from "./venue-geography.js";
import { locationReverseInputSchema } from "./geolocation.js";
export { ISO_3166_ALPHA_2_CODES } from "./iso-3166-alpha-2.js";
import {
  playPitchSurfaceSchema,
  playPitchContributionSchema,
  playShareAudienceSchema,
  playDisplayFrequencySchema,
} from "./events.js";
import { isIanaTimeZone } from "./time/iana-time-zone.js";
import { platformManagerCapabilitySchema } from "./platform-admin.js";
import { interfaceLanguageSchema } from "./interface-language.js";
import { FOOTBALL_FORMAT_PLAYER_COUNTS, footballFormatSchema } from "./football-format.js";
export {
  FOOTBALL_FORMAT_PLAYER_COUNTS,
  FOOTBALL_FORMATS,
  footballFormatLabel,
  footballFormatSchema,
} from "./football-format.js";
export { TEAM_POSITION_ROLES, teamFormationSchema, teamLineupSlotSchema } from "./teams.js";
import { teamFormationSchema, teamLineupSlotSchema } from "./teams.js";
export type { FootballFormatInput } from "./football-format.js";
export * from "./page-banner.js";

export const healthResponseSchema = z.object({
  status: z.literal("ok"),
  service: z.literal("api"),
  version: z.string().min(1),
});

export const usernameSchema = z
  .string()
  .trim()
  .min(3)
  .max(64)
  .regex(/^[a-zA-Z0-9_.-]+$/);

export const refereeUsernameSchema = z
  .string()
  .trim()
  .transform((value) => value.replace(/^@/, ""))
  .pipe(usernameSchema);

export const displayNameSchema = z.string().trim().min(2).max(120);

export const registerSchema = z.object({
  loginUsername: usernameSchema,
  password: z.string().min(10).max(128),
  displayUsername: usernameSchema,
  email: z.string().trim().email().max(320).optional().nullable(),
  displayName: displayNameSchema.optional().nullable(),
  homeLocation: homeLocationSchema.nullable().optional(),
});

export const loginSchema = z.object({
  loginUsername: usernameSchema,
  password: z.string().min(1).max(128),
});

export const sessionResponseSchema = z.object({ ok: z.literal(true) });

export const profilePresentationUpdateSchema = z.object({
  username: usernameSchema,
  displayName: displayNameSchema,
  photoUrl: canonicalUserPhotoUrlSchema,
  bio: z.string().trim().max(500).nullable(),
});

export const userModerationStatusSchema = z.object({
  yellowCardCount: z.number().int().min(0),
  isBanned: z.boolean(),
  banExpiresAt: z.string().datetime().nullable(),
  isReadOnly: z.boolean(),
  readOnlyExpiresAt: z.string().datetime().nullable(),
  isDisabled: z.boolean(),
});

export const meResponseSchema = z.object({
  id: z.string(),
  presentation: z.object({
    username: z.string(),
    displayName: z.string(),
    photoUrl: canonicalUserPhotoUrlSchema,
    bio: z.string().nullable(),
  }),
  transports: z.array(z.enum(["web", "telegram"])),
  /** The account's explicit interface-language choice; null until the person picks one. */
  interfaceLanguage: interfaceLanguageSchema.nullable().optional().default(null),
  platformRoles: z.array(z.literal("PLATFORM_ADMIN")),
  managerCapabilities: z.array(platformManagerCapabilitySchema).optional().default([]),
  communities: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      role: z.enum(["FOUNDER", "COACH", "MEMBER"]),
    }),
  ),
  athletesCommunities: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      role: z.enum(["FOUNDER", "MODERATOR", "MEMBER"]),
    }),
  ),
  moderation: userModerationStatusSchema.optional().default({
    yellowCardCount: 0,
    isBanned: false,
    banExpiresAt: null,
    isReadOnly: false,
    readOnlyExpiresAt: null,
    isDisabled: false,
  }),
  teams: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      slug: z.string(),
      badgeUrl: z.string().url().nullable(),
      isPlayer: z.boolean(),
      responsibilities: z.array(z.enum(["COACH", "ASSISTANT"])),
      capabilities: z
        .array(
          z.enum([
            "EDIT_TEAM",
            "MANAGE_ROSTER",
            "MANAGE_LINEUP",
            "CREATE_CHALLENGE",
            "RESPOND_TO_CHALLENGE",
            "MANAGE_TEAM_EVENTS",
          ]),
        )
        .optional()
        .default([]),
    }),
  ),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;
export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ProfilePresentationUpdateInput = z.infer<typeof profilePresentationUpdateSchema>;
export type UserModerationStatus = z.infer<typeof userModerationStatusSchema>;
export type MeResponse = z.infer<typeof meResponseSchema>;

export const teamCapabilitySchema = z.enum([
  "EDIT_TEAM",
  "MANAGE_ROSTER",
  "MANAGE_LINEUP",
  "CREATE_CHALLENGE",
  "RESPOND_TO_CHALLENGE",
  "MANAGE_TEAM_EVENTS",
]);

export const teamCreateSchema = z.object({
  country: countryCodeSchema.optional().nullable(),
  communityId: z.string().min(1).optional().nullable(),
  name: z.string().trim().min(2).max(100),
  motto: z.string().trim().max(160).optional().nullable(),
  city: z.string().trim().max(100).optional().nullable(),
  houma: z.string().trim().max(100).optional().nullable(),
  badgeUrl: z.string().url().max(2000).optional().nullable(),
  bannerUrl: z.string().url().max(2000).optional().nullable(),
});

export const teamUpdateSchema = teamCreateSchema.omit({ communityId: true }).partial();
export const teamPlayerSchema = z.object({ userId: z.string().min(1) });
export const teamAssistantSchema = z.object({
  userId: z.string().min(1),
  capabilities: z.array(teamCapabilitySchema).min(1).max(6),
});

export const TEAM_STANDARD_FORMATIONS = ["4-3-3", "4-4-2", "4-2-3-1", "3-5-2", "3-4-3"] as const;

export const teamLineupSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    formation: teamFormationSchema,
    matchFormat: footballFormatSchema,
    published: z.boolean().default(false),
    slots: z.array(teamLineupSlotSchema).min(1).max(30),
  })
  .superRefine((input, context) => {
    const expectedPlayers = FOOTBALL_FORMAT_PLAYER_COUNTS[input.matchFormat];
    const outfieldPlayers = input.formation
      .split("-")
      .map(Number)
      .reduce((total, count) => total + count, 0);

    if (outfieldPlayers !== expectedPlayers - 1) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["formation"],
        message: `Formation must contain ${expectedPlayers - 1} outfield players for ${expectedPlayers}v${expectedPlayers}`,
      });
    }

    if (input.slots.length !== expectedPlayers) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["slots"],
        message: `Lineup must contain exactly ${expectedPlayers} slots for this match format`,
      });
    }
  });

export const teamChallengeCreateSchema = z
  .object({
    challengerTeamId: z.string().min(1),
    challengedTeamId: z.string().min(1),
    format: footballFormatSchema,
    proposedAt: z.string().datetime().optional().nullable(),
    proposedEndsAt: z.string().datetime().optional().nullable(),
    placeId: z.string().min(1).optional().nullable(),
    venueName: z.string().trim().min(1).max(120).optional().nullable(),
    address: z.string().trim().max(240).optional().nullable(),
    ...manualVenueGeography,
    message: z.string().trim().max(300).optional().nullable(),
  })
  .superRefine((input, context) => {
    if (input.proposedEndsAt && !input.proposedAt) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["proposedEndsAt"],
        message: "proposedEndsAt requires proposedAt",
      });
    }
    if (
      input.proposedAt &&
      input.proposedEndsAt &&
      new Date(input.proposedEndsAt) <= new Date(input.proposedAt)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["proposedEndsAt"],
        message: "proposedEndsAt must be after proposedAt",
      });
    }
    if (input.placeId && (input.venueName || input.address)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["placeId"],
        message: "Choose a HOOMA Pitch or add a game location, not both",
      });
    }
  });
export const teamChallengeMessageSchema = z.object({
  body: z.string().trim().min(1).max(1000),
});

export type TeamCapabilityInput = z.infer<typeof teamCapabilitySchema>;
export type TeamCreateInput = z.infer<typeof teamCreateSchema>;
export type TeamUpdateInput = z.infer<typeof teamUpdateSchema>;
export type TeamLineupInput = z.infer<typeof teamLineupSchema>;
export type TeamLineupSlotInput = z.infer<typeof teamLineupSlotSchema>;
export type TeamChallengeCreateInput = z.infer<typeof teamChallengeCreateSchema>;

export const eventTypeSchema = z.enum(["PLAY", "WATCH"]);
export const eventStatusSchema = z.enum(["PUBLISHED", "CANCELLED", "COMPLETED"]);
export const skillLevelSchema = z.enum(["BEGINNER", "INTERMEDIATE", "ADVANCED", "MIXED"]);
export const playPitchTypeSchema = z.enum([
  "FIVE_A_SIDE",
  "SEVEN_A_SIDE",
  "ELEVEN_A_SIDE",
  "FUTSAL",
  "STREET",
  "OTHER",
]);
export const playEventVisibilitySchema = z.enum(["OPEN", "PRIVATE"]);
export const watchEventKindSchema = z.enum(["MATCH", "CULTURAL"]);
export const watchCulturalCategorySchema = z.enum([
  "MUSIC",
  "CONCERT",
  "COMEDY",
  "ART",
  "SCREENING",
  "FOOD",
  "COMMUNITY",
  "OTHER",
]);

const watchMatchEventDetailsSchema = z.object({
  kind: z.literal("MATCH"),
  teamOneName: z.string().trim().min(1).max(100),
  teamOneLogoUrl: z.string().trim().url().max(4000).optional().nullable(),
  teamTwoName: z.string().trim().min(1).max(100),
  teamTwoLogoUrl: z.string().trim().url().max(4000).optional().nullable(),
});

const watchCulturalEventDetailsSchema = z.object({
  kind: z.literal("CULTURAL"),
  culturalCategory: watchCulturalCategorySchema,
  imageUrl: z.string().trim().url().max(4000).optional().nullable(),
});

export const watchEventDetailsSchema = z.preprocess(
  (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value) || "kind" in value)
      return value;
    return { ...value, kind: "MATCH" };
  },
  z.discriminatedUnion("kind", [watchMatchEventDetailsSchema, watchCulturalEventDetailsSchema]),
);

export const eventCreateSchema = z
  .object({
    communityId: z.string().min(1).optional().nullable(),
    placeId: z.string().min(1).optional().nullable(),
    pitchBookingId: z.string().min(1).optional().nullable(),
    type: eventTypeSchema.default("PLAY"),
    title: z.string().trim().max(220).default(""),
    description: z.string().trim().max(1200).optional().nullable(),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime().optional().nullable(),
    // The client sends the zone of the venue or device; no country default is assumed.
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine(isIanaTimeZone, "Timezone must be a valid IANA timezone"),
    venueName: z.string().trim().max(120).optional().nullable(),
    address: z.string().trim().max(240).optional().nullable(),
    capacity: z.number().int().positive().max(1000).optional().nullable(),
    waitlistEnabled: z.boolean().default(true),
    entryFeeMinor: z.number().int().min(0).max(100_000_000).default(0),
    currency: z.string().trim().length(3).default("TND"),
    /** Extra weekly copies of a Play game, created as ordinary independent games. */
    repeatWeeks: z.number().int().min(0).max(11).default(0),
    play: z
      .object({
        displayFrequency: playDisplayFrequencySchema.optional(),
        pitchType: playPitchTypeSchema.optional(),
        pitchSurface: playPitchSurfaceSchema.optional(),
        ...manualVenueGeography,
        /** Exact point for an Other location game, placed on the map; both coordinates or none. */
        venuePin: locationReverseInputSchema.optional().nullable(),
        pitchContribution: playPitchContributionSchema.optional(),
        audience: playShareAudienceSchema.optional(),
        shareToHomeNow: z.boolean().optional(),
        skillLevel: skillLevelSchema.default("MIXED"),
        format: footballFormatSchema,
        visibility: playEventVisibilitySchema.default("OPEN"),
        reconfirmationEnabled: z.boolean().default(false),
        // Stored handles are lowercase, so a typed handle resolves in any case.
        refereeUsername: refereeUsernameSchema.transform((value) => value.toLowerCase()).optional(),
        refereeSelf: z.boolean().optional(),
      })
      .refine((play) => !(play.refereeSelf && play.refereeUsername), {
        message: "Choose yourself or one HOOMA username as referee, not both",
        path: ["refereeSelf"],
      })
      .optional()
      .nullable(),
    watch: watchEventDetailsSchema.optional().nullable(),
  })
  .superRefine((input, context) => {
    if (input.play?.visibility === "PRIVATE" && input.play.shareToHomeNow) {
      context.addIssue({
        code: "custom",
        path: ["play", "shareToHomeNow"],
        message: "Private games cannot be shared to HOOMA NOW",
      });
    }
    if (input.play?.venuePin && (input.type !== "PLAY" || input.placeId || !input.address)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["play", "venuePin"],
        message: "A map pin needs an address, and no HOOMA Pitch",
      });
    }
    if (input.play?.displayFrequency && input.repeatWeeks > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["repeatWeeks"],
        message: "A match frequency label cannot create extra games",
      });
    }
    if (
      input.play?.visibility === "PRIVATE" &&
      input.play.audience?.kind !== undefined &&
      input.play.audience.kind !== "EVERYONE"
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["play", "audience"],
        message: "A private match cannot be shared with a Squad or HOOMA Community",
      });
    }
    if (input.repeatWeeks > 0 && (input.type !== "PLAY" || input.pitchBookingId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["repeatWeeks"],
        message: "Only a Play game outside a pitch reservation can repeat weekly",
      });
    }
    if ((input.title || input.type === "WATCH") && input.title.length < 2) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["title"],
        message: "A title must have at least two characters",
      });
    }
    if (input.type === "PLAY") {
      if (!input.play) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["play"],
          message: "Play details are required for PLAY events",
        });
      }
      if (
        input.play?.visibility === "PRIVATE" &&
        input.play.audience &&
        input.play.audience.kind !== "EVERYONE"
      ) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["play", "audience"],
          message: "Private matches cannot be shared with a Squad or HOOMA Community",
        });
      }
      if (input.play && !input.play.pitchType && !input.play.pitchSurface) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["play", "pitchSurface"],
          message: "Choose a pitch surface",
        });
      }
      if (input.play?.pitchContribution && !input.placeId && !input.address) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["address"],
          message: "Choose a HOOMA Pitch or set a location",
        });
      }
      if (input.placeId && (input.venueName || input.address)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["placeId"],
          message: "Choose a HOOMA Pitch or add a game location, not both",
        });
      }
      if (input.watch) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["watch"],
          message: "Watch details are only valid for WATCH events",
        });
      }
    }
    if (input.type === "WATCH") {
      if (!input.placeId) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["placeId"],
          message: "An approved Place is required for WATCH events",
        });
      }
      if (!input.watch) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["watch"],
          message: "Watch event details are required for WATCH events",
        });
      }
      if (input.play) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["play"],
          message: "Play details are only valid for PLAY events",
        });
      }
      if (input.venueName || input.address) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["placeId"],
          message: "WATCH venue information comes from the selected canonical Place",
        });
      }
    }
    if (input.endsAt && new Date(input.endsAt) <= new Date(input.startsAt)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endsAt"],
        message: "endsAt must be after startsAt",
      });
    }
  });
export const eventUpdateSchema = z.object({
  title: z.string().trim().min(2).max(220).optional(),
  description: z.string().trim().max(1200).optional().nullable(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional().nullable(),
  timezone: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .refine(isIanaTimeZone, "Timezone must be a valid IANA timezone")
    .optional(),
  venueName: z.string().trim().max(120).optional().nullable(),
  address: z.string().trim().max(240).optional().nullable(),
  capacity: z.number().int().positive().max(1000).optional().nullable(),
  waitlistEnabled: z.boolean().optional(),
  play: z
    .object({
      visibility: playEventVisibilitySchema.optional(),
      reconfirmationEnabled: z.boolean().optional(),
      /** Re-pin an Other location game; null clears the pin; absent keeps it (cleared by an address change). */
      venuePin: locationReverseInputSchema.nullable().optional(),
      ...manualVenueGeography,
    })
    .optional(),
  watch: watchEventDetailsSchema.optional(),
});
export const eventFormationSchema = z.object({
  name: z.string().trim().min(1).max(80),
  format: footballFormatSchema,
  published: z.boolean().default(false),
  /** The saved record the editor started from; a changed save is refused if a newer one exists. */
  baseRecordId: z.string().min(1).optional().nullable(),
  slots: z
    .array(
      z.object({
        userId: z.string().min(1).optional().nullable(),
        team: z.enum(["A", "B"]),
        position: z.string().trim().min(1).max(20),
        label: z.string().trim().min(1).max(32),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
      }),
    )
    .max(30),
});
export const eventLineupManagerSchema = z.object({ userId: z.string().min(1) });
export const eventCheckInSchema = z.object({
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
});
export const eventChatMessageSchema = z.object({ body: z.string().trim().min(1).max(1200) });
export type PlayEventVisibility = z.infer<typeof playEventVisibilitySchema>;
export type WatchEventKind = z.infer<typeof watchEventKindSchema>;
export type WatchCulturalCategory = z.infer<typeof watchCulturalCategorySchema>;
export type WatchEventDetailsInput = z.infer<typeof watchEventDetailsSchema>;
export type EventCreateInput = z.infer<typeof eventCreateSchema>;
export type EventUpdateInput = z.infer<typeof eventUpdateSchema>;
export type EventFormationInput = z.infer<typeof eventFormationSchema>;

export * from "./rides.js";

export * from "./athletes.js";

export * from "./gear-up.js";

export * from "./donations.js";
export * from "./fundraising.js";
