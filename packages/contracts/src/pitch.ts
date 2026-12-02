import { z } from "zod";
import { footballFormatSchema, type FootballFormatInput } from "./football-format.js";
import { cashCurrencySchema } from "./money.js";
import {
  PLACE_OWNER_IMAGE_LIMIT,
  placeSuggestionSchema,
  type PlaceSuggestionResult,
  type PublicPlaceSummary,
} from "./places.js";

export const pitchCapabilityKindSchema = z.literal("PITCH");
export const pitchRentalCurrencySchema = cashCurrencySchema;
export const pitchReviewTargetSchema = z.enum(["INITIAL_SUGGESTION", "OWNER_REVISION"]);

export const pitchSuggestionSchema = z.object({
  hourlyRateMinor: z.number().int().min(0).max(100_000_000),
  currency: pitchRentalCurrencySchema,
});

export const pitchPlaceSuggestionSchema = z
  .object({
    place: placeSuggestionSchema,
    pitch: pitchSuggestionSchema,
  })
  .superRefine((input, context) => {
    const images = input.place.imageUrls.length
      ? input.place.imageUrls
      : input.place.imageUrl
        ? [input.place.imageUrl]
        : [];
    if (input.place.submissionOrigin === "OWNER" && images.length > PLACE_OWNER_IMAGE_LIMIT) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["place", "imageUrls"],
        message: `Owner Pitch submissions support up to ${PLACE_OWNER_IMAGE_LIMIT} photos`,
      });
    }
  });

export const pitchApplicationSchema = z.object({
  summary: z.string().trim().min(10).max(1500),
  hourlyRateMinor: z.number().int().min(0).max(100_000_000),
  currency: pitchRentalCurrencySchema,
});

export const pitchOperationalProfileUpdateSchema = pitchApplicationSchema;

export const pitchResourceSurfaceTypeSchema = z.enum([
  "ARTIFICIAL_TURF",
  "NATURAL_GRASS",
  "HARD_SURFACE",
  "OTHER",
]);
export const pitchResourceEnvironmentSchema = z.enum(["OUTDOOR", "INDOOR", "COVERED"]);
export const pitchResourceCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    format: footballFormatSchema,
    surfaceType: pitchResourceSurfaceTypeSchema,
    environment: pitchResourceEnvironmentSchema,
    floodlit: z.boolean().default(false),
    slotDurationMinutes: z.number().int().min(1).max(1440).default(60),
  })
  .strict();
export const pitchResourceUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    format: footballFormatSchema.optional(),
    surfaceType: pitchResourceSurfaceTypeSchema.optional(),
    environment: pitchResourceEnvironmentSchema.optional(),
    floodlit: z.boolean().optional(),
    slotDurationMinutes: z.number().int().min(1).max(1440).optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
  })
  .strict()
  .refine(
    (input) => Object.keys(input).length > 0,
    "At least one Pitch resource field is required",
  );

export type PitchCapabilityKind = z.infer<typeof pitchCapabilityKindSchema>;
export type PitchRentalCurrency = z.infer<typeof pitchRentalCurrencySchema>;
export type PitchReviewTarget = z.infer<typeof pitchReviewTargetSchema>;
export type PitchSuggestionInput = z.infer<typeof pitchSuggestionSchema>;
export type PitchPlaceSuggestionInput = z.infer<typeof pitchPlaceSuggestionSchema>;
export type PitchPlaceSuggestionResult = PlaceSuggestionResult;
export type PitchApplicationInput = z.infer<typeof pitchApplicationSchema>;
export type PitchOperationalProfileUpdateInput = z.infer<
  typeof pitchOperationalProfileUpdateSchema
>;
export type PitchResourceSurfaceType = z.infer<typeof pitchResourceSurfaceTypeSchema>;
export type PitchResourceEnvironment = z.infer<typeof pitchResourceEnvironmentSchema>;
export type PitchResourceCreateInput = z.infer<typeof pitchResourceCreateSchema>;
export type PitchResourceUpdateInput = z.infer<typeof pitchResourceUpdateSchema>;
export type PitchResourceSummary = {
  readonly id: string;
  readonly name: string;
  readonly format: FootballFormatInput;
  readonly surfaceType: PitchResourceSurfaceType;
  readonly environment: PitchResourceEnvironment;
  readonly floodlit: boolean;
  readonly slotDurationMinutes: number;
  readonly sortOrder: number;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export interface PublicPitch {
  readonly id: string;
  readonly summary: string | null;
  readonly hourlyRateMinor: number;
  readonly currency: PitchRentalCurrency;
  readonly place: PublicPlaceSummary;
}

export interface ManagedPitchApprovedState {
  readonly id: string;
  readonly summary: string | null;
  readonly hourlyRateMinor: number;
  readonly currency: PitchRentalCurrency;
  readonly approvedAt: string | null;
}

export interface ManagedPitchPendingApplication {
  readonly id: string;
  readonly summary: string;
  readonly hourlyRateMinor: number | null;
  readonly currency: PitchRentalCurrency | null;
  readonly submittedAt: string;
}

export interface ManagedPitchRejectedApplication {
  readonly id: string;
  readonly summary: string;
  readonly hourlyRateMinor: number | null;
  readonly currency: PitchRentalCurrency | null;
  readonly submittedAt: string;
  readonly reviewedAt: string | null;
  readonly reviewNote: string | null;
}

export interface PitchManagementState {
  readonly place: PublicPlaceSummary;
  readonly verifiedOwnership: boolean;
  readonly approvedPitch: ManagedPitchApprovedState | null;
  readonly pendingApplication: ManagedPitchPendingApplication | null;
  readonly latestRejectedApplication: ManagedPitchRejectedApplication | null;
}
