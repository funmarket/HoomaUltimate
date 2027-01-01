import { z } from "zod";
export { contactPhoneSchema } from "./contact-phone.js";
import { countryCodeSchema } from "./countries.js";
import { isIanaTimeZone } from "./time/iana-time-zone.js";

export const placeSubmissionOriginSchema = z.enum(["OWNER", "FANHUB"]);

export const placeMenuItemSchema = z.object({
  name: z.string().trim().min(1).max(120),
  price: z.number().min(0).max(1_000_000),
  currency: z.string().trim().length(3).default("TND"),
});

export const PLACE_IMAGE_RECONCILE_TOPIC = "place.image.reconcile-object";
const placeMediaIdentitySchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9_-]+$/);
export const placeImageCleanupPayloadSchema = z
  .object({
    placeId: placeMediaIdentitySchema,
    imageId: placeMediaIdentitySchema,
    objectKey: z.string().min(1).max(500),
  })
  .strict();
export type PlaceImageCleanupPayload = z.infer<typeof placeImageCleanupPayloadSchema>;

export function placeManagedImagePath(placeId: string, imageId: string): string {
  return `/api/public/v1/places/${encodeURIComponent(placeId)}/images/${encodeURIComponent(imageId)}/content`;
}

export function placeImageObjectKey(placeId: string, imageId: string): string {
  return `place-images/${placeId}/${imageId}`;
}

export const PLACE_OWNER_IMAGE_LIMIT = 3;
export const PLACE_VENUE_OWNER_IMAGE_LIMIT = 6;
export const PLACE_FAN_PITCH_SUBMISSION_IMAGE_LIMIT = 4;
export const PLACE_APP_ADMIN_IMAGE_LIMIT = 6;
export const PLACE_IMAGE_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const PLACE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

export const placeImageUrlSchema = z
  .string()
  .trim()
  .url()
  .max(4000)
  .superRefine((value, context) => {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      return;
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Place photo links must use http or https",
      });
    }
    if (url.username || url.password) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Place photo links cannot contain credentials",
      });
    }
  });

export const placeExternalImageInputSchema = z.object({ url: placeImageUrlSchema }).strict();
export const placeImageOrderSchema = z
  .object({
    imageIds: z.array(z.string().trim().min(1)).min(1),
  })
  .strict();
export const placeImageContentTypeSchema = z.enum(PLACE_IMAGE_CONTENT_TYPES);

const placeSuggestionBaseSchema = z.object({
  name: z.string().trim().min(2).max(160),
  address: z.string().trim().min(3).max(300),
  city: z.string().trim().max(100).optional().nullable(),
  countryCode: countryCodeSchema.optional().nullable(),
  houma: z.string().trim().max(100).optional().nullable(),
  latitude: z.number().min(-90).max(90).optional().nullable(),
  longitude: z.number().min(-180).max(180).optional().nullable(),
  phone: z.string().trim().max(60).optional().nullable(),
  websiteUrl: z.string().trim().url().max(2000).optional().nullable(),
  imageUrl: placeImageUrlSchema.optional().nullable(),
  imageUrls: z.array(placeImageUrlSchema).max(4).optional().default([]),
  description: z.string().trim().max(2000).optional().nullable(),
  category: z.string().trim().max(120).optional().nullable(),
  email: z.string().trim().email().max(320).optional().nullable(),
  menuItems: z.array(placeMenuItemSchema).max(20).optional().default([]),
});

export const placeUpdateSchema = placeSuggestionBaseSchema
  .omit({ imageUrl: true, imageUrls: true, menuItems: true })
  .partial()
  .extend({
    menuItems: z.array(placeMenuItemSchema).max(20).optional(),
  })
  .strict();

export const placePitchListingUpdateSchema = placeUpdateSchema.omit({ menuItems: true });

const venueCountryCodeSchema = countryCodeSchema;
const venueTimezoneSchema = z.string().min(1).max(100).refine(isIanaTimeZone);

/** A venue's country and IANA time zone, both present (used when a new Place is registered). */
export const placeVenueLocationPairSchema = z
  .object({ countryCode: venueCountryCodeSchema, timezone: venueTimezoneSchema })
  .strict();

export const placeSuggestionSchema = placeSuggestionBaseSchema.extend({
  venueLocation: placeVenueLocationPairSchema.optional(),
  intent: z.undefined().optional(),
  submissionOrigin: placeSubmissionOriginSchema.default("FANHUB"),
});

/** Only the Places submission route accepts the Venue registration capability.
 * Pitch and other existing writers keep the original Place contract and four-link limit. */
export const venuePlaceSuggestionSchema = placeSuggestionSchema.extend({
  intent: z.literal("VENUES"),
  imageUrls: z.array(placeImageUrlSchema).max(PLACE_VENUE_OWNER_IMAGE_LIMIT).optional().default([]),
});
export const placeSubmissionSchema = z.union([venuePlaceSuggestionSchema, placeSuggestionSchema]);

export const placeVenueLocationUpdateSchema = z
  .object({
    countryCode: venueCountryCodeSchema.nullable(),
    timezone: venueTimezoneSchema.nullable(),
    // Automatic initialization: write only when the Place has neither value, atomically.
    onlyIfUnset: z.boolean().optional(),
    onlyIfTimezoneUnset: z.literal(true).optional(),
  })
  .strict()
  .refine(
    ({ countryCode, timezone }) => (countryCode === null) === (timezone === null),
    "Country and time zone must both be set or both be cleared",
  )
  .refine(
    ({ countryCode, onlyIfUnset, onlyIfTimezoneUnset }) =>
      (!onlyIfUnset && !onlyIfTimezoneUnset) || countryCode !== null,
    "Automatic initialization needs both a country and a time zone",
  );

export const placeOwnershipClaimSchema = z.object({
  evidence: z.string().trim().min(10).max(4000),
});

export type PlaceSubmissionOrigin = z.infer<typeof placeSubmissionOriginSchema>;
export type PlaceExternalImageInput = z.infer<typeof placeExternalImageInputSchema>;
export type PlaceImageOrderInput = z.infer<typeof placeImageOrderSchema>;
export type PlaceImageContentType = z.infer<typeof placeImageContentTypeSchema>;
export type PlaceMenuItemInput = z.infer<typeof placeMenuItemSchema>;
export type PlaceSuggestionInput = z.infer<typeof placeSubmissionSchema>;
export type PlaceUpdateInput = z.infer<typeof placeUpdateSchema>;
export type PlaceVenueLocationUpdateInput = z.infer<typeof placeVenueLocationUpdateSchema>;
export type PlaceVenueLocation = {
  readonly countryCode: string | null;
  readonly timezone: string | null;
};
export type PlaceVenueLocationPairInput = z.infer<typeof placeVenueLocationPairSchema>;
export type PlaceOwnershipClaimInput = z.infer<typeof placeOwnershipClaimSchema>;
export type PlaceDuplicateMatch = "NAME_ADDRESS" | "PHONE" | "WEBSITE" | "NAME_COORDINATES";
export type PlaceModerationStatus = "PENDING" | "APPROVED" | "REJECTED";

/** Private, bounded list of Places the signed-in account submitted or currently owns. */
export const myPlacesQuerySchema = z
  .object({ after: z.string().trim().min(1).max(120).optional() })
  .strict();
export interface MyPlaceItem {
  readonly venueRegistration?: boolean;
  readonly id: string;
  readonly name: string;
  readonly city: string | null;
  readonly houma: string | null;
  readonly countryCode: string | null;
  readonly submissionOrigin: PlaceSubmissionOrigin | null;
  readonly moderationStatus: PlaceModerationStatus;
  readonly pitchStatus: PlaceModerationStatus | null;
  readonly submittedByMe: boolean;
  readonly verifiedOwner: boolean;
  readonly canManagePlace: boolean;
  readonly canEditPitchListing: boolean;
}
export interface MyPlacesPageResult {
  readonly items: readonly MyPlaceItem[];
  readonly nextCursor: string | null;
}

export interface PublicPlaceMenuItem {
  readonly id: string;
  readonly name: string;
  readonly price: number;
  readonly currency: string;
}

export interface PublicPlaceImage {
  readonly id: string;
  readonly imageUrl: string;
  readonly sortOrder: number;
}

export interface PublicPlaceSummary {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly address: string;
  readonly city: string | null;
  readonly houma: string | null;
  readonly countryCode: string | null;
  readonly timezone: string | null;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly phone: string | null;
  readonly websiteUrl: string | null;
  readonly imageUrl: string | null;
  readonly images: readonly PublicPlaceImage[];
  readonly description: string | null;
  readonly category: string | null;
  readonly email: string | null;
  readonly menuItems: readonly PublicPlaceMenuItem[];
  readonly submissionOrigin: PlaceSubmissionOrigin | null;
  readonly hasActiveVerifiedOwnership?: boolean;
  /** Public routing fact, present on Place detail and existing Pitch suggestion responses. */
  readonly hasApprovedPitch?: boolean;
}

export interface PlaceSuggestionResult {
  readonly outcome: "CREATED" | "EXISTING";
  readonly place: PublicPlaceSummary;
  readonly status: PlaceModerationStatus;
  readonly matchedBy: PlaceDuplicateMatch | null;
  readonly archivedAt: string | null;
}

export interface ManagedPlaceSummary extends PublicPlaceSummary {
  readonly venueRegistration?: boolean;
  readonly moderationStatus: PlaceModerationStatus;
  readonly archivedAt: string | null;
}

export interface PlaceManagementState extends ManagedPlaceSummary {
  readonly mediaImageLimit: number | null;
}

export interface PlaceReviewApplicant {
  readonly userId: string;
  readonly username: string;
  readonly displayName: string;
}

export interface PlaceReviewQueueItem {
  readonly id: string;
  readonly status: PlaceModerationStatus;
  readonly createdAt: string;
  readonly reviewedAt: string | null;
  readonly reviewNote: string | null;
  readonly applicant: PlaceReviewApplicant;
  readonly place: PublicPlaceSummary;
}

export interface PlaceOwnershipReviewQueueItem extends PlaceReviewQueueItem {
  readonly evidence: string;
}
