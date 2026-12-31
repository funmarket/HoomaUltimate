import { z } from "zod";
import { footballFormatSchema, type FootballFormatInput } from "../football-format.js";
import { cashCurrencySchema } from "../money.js";
import {
  PLACE_OWNER_IMAGE_LIMIT,
  placeSuggestionSchema,
  placeVenueLocationPairSchema,
  type PlaceSuggestionResult,
  type PublicPlaceSummary,
} from "../places.js";
import {
  pitchResourceEnvironmentSchema,
  pitchResourceSurfaceTypeSchema,
  type PitchResourceEnvironment,
  type PitchResourceSurfaceType,
} from "./resources.js";

export const pitchListingFacilitySchema = z.enum([
  "LIGHTING",
  "CHANGING_ROOMS",
  "SHOWERS",
  "PARKING",
  "RESTROOMS",
  "STANDS",
  "RESTAURANT_CAFE",
  "ROOF",
  "SAUNA",
  "SHOPPING_MALL",
]);

export const pitchListingDetailsSchema = z
  .object({
    environment: pitchResourceEnvironmentSchema,
    surfaceType: pitchResourceSurfaceTypeSchema,
    formats: z
      .array(footballFormatSchema)
      .min(1)
      .max(7)
      .refine((values) => new Set(values).size === values.length),
    facilities: z
      .array(pitchListingFacilitySchema)
      .max(pitchListingFacilitySchema.options.length)
      .refine((values) => new Set(values).size === values.length),
  })
  .strict();

export type PitchListingDetails = z.infer<typeof pitchListingDetailsSchema>;
export type PitchListingFacility = z.infer<typeof pitchListingFacilitySchema>;

export const pitchCapabilityKindSchema = z.literal("PITCH");

export const pitchRentalCurrencySchema = cashCurrencySchema;

export const pitchReviewTargetSchema = z.enum(["INITIAL_SUGGESTION", "OWNER_REVISION"]);

export const pitchContactPhoneSchema = z
  .string()
  .trim()
  .max(60)
  .refine((value) => /^[+\d\s().-]+$/.test(value) && value.replace(/\D/g, "").length >= 5, {
    message: "A valid venue phone number is required",
  });

export const pitchPlaceSuggestionSchema = z
  .object({
    place: placeSuggestionSchema,
    // Detected venue country and time zone, applied only when a genuinely new Place is created.
    venueLocation: placeVenueLocationPairSchema.optional(),
    listingDetails: pitchListingDetailsSchema.optional(),
  })
  .superRefine((input, context) => {
    if (!pitchContactPhoneSchema.safeParse(input.place.phone).success) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["place", "phone"],
        message: "A valid venue phone number is required",
      });
    }
    if (input.venueLocation && input.place.submissionOrigin !== "OWNER") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["venueLocation"],
        message: "Only an owner submission can set the venue country and time zone",
      });
    }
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
});

export const pitchListingSummaryUpdateSchema = z
  .object({
    summary: pitchApplicationSchema.shape.summary,
    listingDetails: pitchListingDetailsSchema.optional(),
  })
  .strict();

export type PitchCapabilityKind = z.infer<typeof pitchCapabilityKindSchema>;

export type PitchRentalCurrency = z.infer<typeof pitchRentalCurrencySchema>;

export type PitchReviewTarget = z.infer<typeof pitchReviewTargetSchema>;

export type PitchPlaceSuggestionInput = z.infer<typeof pitchPlaceSuggestionSchema>;

export type PitchPlaceSuggestionResult = PlaceSuggestionResult;

export type PitchApplicationInput = z.infer<typeof pitchApplicationSchema>;

export type PitchListingSummaryUpdateInput = z.infer<typeof pitchListingSummaryUpdateSchema>;

export type PitchListingEditorRole = "ORIGINAL_PUBLISHER" | "VERIFIED_OWNER" | "PLATFORM_ADMIN";

export interface PitchListingEditorState {
  readonly place: PublicPlaceSummary;
  readonly role: PitchListingEditorRole;
  readonly summary: string | null;
  readonly listingDetails: PitchListingDetails | null;
}

export interface PublicPitch {
  readonly id: string;
  readonly directorySource: "OWNER" | "FANHUB" | null;
  readonly hasActiveVerifiedOwnership: boolean;
  readonly summary: string | null;
  readonly listingDetails?: PitchListingDetails | null;
  readonly resourcePricing?: {
    readonly activeResourceCount: number;
    readonly rates: readonly {
      readonly resourceId: string;
      readonly name: string;
      readonly amountMinor: number;
      readonly currency: PitchRentalCurrency;
      readonly format: FootballFormatInput;
      readonly surfaceType: PitchResourceSurfaceType;
      readonly environment: PitchResourceEnvironment;
      readonly floodlit: boolean;
      readonly slotDurationMinutes: number;
    }[];
    readonly startingRate: {
      readonly amountMinor: number;
      readonly currency: PitchRentalCurrency;
    } | null;
  };
  readonly place: PublicPlaceSummary;
}

export interface ManagedPitchApprovedState {
  readonly id: string;
  readonly summary: string | null;
  readonly listingDetails: PitchListingDetails | null;
  readonly approvedAt: string | null;
}

export interface ManagedPitchPendingApplication {
  readonly id: string;
  readonly summary: string;
  readonly submittedAt: string;
}

export interface ManagedPitchRejectedApplication {
  readonly id: string;
  readonly summary: string;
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
