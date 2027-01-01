import { z } from "zod";
import { footballFormatSchema } from "./football-format.js";

export const playLookingForSchema = z.enum(["GAME", "TEAM"]);

/**
 * Desired player availability, set per field: publication and each intention are independent.
 * Only the fields sent change; the server never replaces the whole row.
 */
export const playPlayerAvailabilityInputSchema = z
  .object({
    isPublished: z.boolean().optional(),
    lookingForGame: z.boolean().optional(),
    lookingForTeam: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.values(value).some((field) => field !== undefined), {
    message: "At least one availability field is required",
  });

/** Adapter for older cached clients that still PUT one exclusive value. Retired with `lookingFor`. */
export const playPlayerListingInputSchema = z.object({
  lookingFor: playLookingForSchema,
});

export const playTeamOfferInputSchema = z.object({
  teamId: z.string().min(1),
  message: z.string().trim().max(240).optional().nullable(),
});

export const playEventInviteInputSchema = z.object({
  eventId: z.string().min(1),
});

/** Recorded Play attendance for a player card. `rate` stays null until enough outcomes are recorded. */
export const playAttendanceSummarySchema = z.object({
  recorded: z.number().int().min(0),
  attended: z.number().int().min(0),
  rate: z.number().min(0).max(1).nullable(),
});

export type PlayAttendanceSummary = z.infer<typeof playAttendanceSummarySchema>;
export type PlayLookingFor = z.infer<typeof playLookingForSchema>;
export type PlayPlayerAvailabilityInput = z.infer<typeof playPlayerAvailabilityInputSchema>;
export type PlayPlayerListingInput = z.infer<typeof playPlayerListingInputSchema>;
export type PlayTeamOfferInput = z.infer<typeof playTeamOfferInputSchema>;
export type PlayEventInviteInput = z.infer<typeof playEventInviteInputSchema>;

/** Optional narrowing of the open-matches list; without it the list is unchanged. */
export const openPlayFilterSchema = z.object({
  placeId: z.string().trim().min(1).max(128).optional(),
  format: footballFormatSchema.optional(),
  community: z.string().min(1).max(64).optional(),
  from: z.string().datetime().optional(),
  to: z.string().datetime().optional(),
  organiser: z.literal("1").optional(),
  location: z.literal("1").optional(),
});
export type OpenPlayFilterInput = z.infer<typeof openPlayFilterSchema>;
