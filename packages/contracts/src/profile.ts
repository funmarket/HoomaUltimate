import { canonicalUserPhotoUrlSchema } from "./user-photo.js";
import { z } from "zod";
import {
  TEAM_POSITION_ROLES,
  displayNameSchema,
  skillLevelSchema,
  usernameSchema,
} from "./index.js";

export const PROFILE_IDENTITIES = ["PLAYER", "FAN", "GAMER", "ATHLETE", "REFEREE"] as const;
export const PROFILE_AVATAR_RECONCILE_TOPIC = "profile.avatar.reconcile";
export const profileAvatarCleanupPayloadSchema = z.object({
  userId: z.string().min(1),
  mediaId: z.string().uuid(),
  objectKey: z.string().min(1),
});
export const profileIdentitySchema = z.enum(PROFILE_IDENTITIES);

export const profileVisibilitySchema = z
  .object({
    showDriverStatusOnPublicProfile: z.boolean().default(false),
    showDriverVehicleOnPublicProfile: z.boolean().default(false),
    showPitchOwnershipOnPublicProfile: z.boolean().default(false),
  })
  .strict();
export const profileVisibilityUpdateSchema = z
  .object({
    showDriverStatusOnPublicProfile: z.boolean().optional(),
    showDriverVehicleOnPublicProfile: z.boolean().optional(),
    showPitchOwnershipOnPublicProfile: z.boolean().optional(),
  })
  .strict()
  .refine(
    (input) => Object.keys(input).length > 0,
    "At least one visibility preference is required",
  );
export type ProfileVisibilityUpdate = z.infer<typeof profileVisibilityUpdateSchema>;
export type ProfileVisibility = z.infer<typeof profileVisibilitySchema>;

export const refereeDirectoryQuerySchema = z.object({
  cursor: usernameSchema.optional(),
});
export const refereeDirectoryItemSchema = z
  .object({
    username: usernameSchema,
    displayName: z.string(),
    photoUrl: canonicalUserPhotoUrlSchema,
  })
  .strict();
/** A signed-in appointment picker gets only public presentation, never account IDs or roles. */
export const refereeAppointmentCandidateSchema = refereeDirectoryItemSchema.pick({
  username: true,
  displayName: true,
});
export type RefereeAppointmentCandidate = z.infer<typeof refereeAppointmentCandidateSchema>;
export const refereeAppointmentSearchResultSchema = z.object({
  items: z.array(refereeAppointmentCandidateSchema).max(12),
});
export type RefereeAppointmentSearchResult = z.infer<typeof refereeAppointmentSearchResultSchema>;

export const refereeTeammatePageSchema = z.object({
  items: z.array(refereeAppointmentCandidateSchema).max(50),
  nextCursor: usernameSchema.nullable(),
});
export type RefereeTeammatePage = z.infer<typeof refereeTeammatePageSchema>;

export const refereeDirectoryPageSchema = z.object({
  items: z.array(refereeDirectoryItemSchema),
  nextCursor: usernameSchema.nullable(),
});
export type RefereeDirectoryPage = z.infer<typeof refereeDirectoryPageSchema>;

export const playerProfileInputSchema = z.object({
  skillLevel: skillLevelSchema,
  preferredPositions: z.array(z.enum(TEAM_POSITION_ROLES)).max(5),
});

export const profileUpdateSchema = z
  .object({
    username: usernameSchema,
    displayName: displayNameSchema,
    photoUrl: canonicalUserPhotoUrlSchema,
    bio: z.string().trim().max(280).nullable(),
    identities: z.array(profileIdentitySchema).max(PROFILE_IDENTITIES.length),
    player: playerProfileInputSchema.nullable(),
    refereeDirectoryOptIn: z.boolean().optional(),
  })
  .superRefine((input, context) => {
    if (input.refereeDirectoryOptIn && !input.identities.includes("REFEREE")) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["refereeDirectoryOptIn"],
        message: "Referee identity is required for directory opt-in",
      });
    }
    const isPlayer = input.identities.includes("PLAYER");
    if (isPlayer && !input.player) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["player"],
        message: "Player details are required when Player identity is selected",
      });
    }
    if (!isPlayer && input.player) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["player"],
        message: "Player details are only valid when Player identity is selected",
      });
    }
  });

export const profileResponseSchema = z.object({
  id: z.string(),
  presentation: z.object({
    username: z.string(),
    displayName: z.string(),
    photoUrl: canonicalUserPhotoUrlSchema,
    bio: z.string().nullable(),
  }),
  identities: z.array(profileIdentitySchema),
  refereeDirectoryOptIn: z.boolean().optional(),
  player: z
    .object({
      skillLevel: skillLevelSchema,
      preferredPositions: z.array(z.enum(TEAM_POSITION_ROLES)).max(5),
      overallRating: z.number().int().min(0).max(100),
    })
    .nullable(),
});

export type ProfileIdentity = z.infer<typeof profileIdentitySchema>;
export type PlayerProfileInput = z.infer<typeof playerProfileInputSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateSchema>;
export type ProfileResponse = z.infer<typeof profileResponseSchema>;
