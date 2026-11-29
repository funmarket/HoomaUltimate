import { z } from "zod";
import { athletesSportSchema } from "./athletes.js";
import { helpAudienceScopeSchema } from "./help.js";
import { helpRequestTypeSchema, helpTaxonomyNeedKindSchema } from "./help-taxonomy.js";

const id = z.string().trim().min(1);
const optionalId = id.optional().nullable();
const optionalText = (max: number) => z.string().trim().min(1).max(max).optional().nullable();
const searchText = (max: number) =>
  z.preprocess((value) => {
    if (typeof value !== "string") return value;
    return value.trim() || undefined;
  }, z.string().min(1).max(max).optional());

export const DONATION_IMAGE_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const DONATION_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
export const DONATION_IMAGE_MAX_COUNT = 4;
export const DONATION_IMAGE_RECONCILE_TOPIC = "donations.image.reconcile-object";
export const DONATION_IMAGE_CLEANUP_TOPIC = DONATION_IMAGE_RECONCILE_TOPIC;

export const donationItemConditionSchema = z.enum(["NEW", "LIKE_NEW", "GOOD", "FAIR"]);
export const donationOfferStatusSchema = z.enum(["OPEN", "FULFILLED", "CANCELLED", "EXPIRED"]);
export const donationClaimStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "DECLINED",
  "WITHDRAWN",
  "FULFILLED",
]);
export const donationImageSourceSchema = z.enum(["UPLOAD", "EXTERNAL_URL"]);
export const donationImageContentTypeSchema = z.enum(DONATION_IMAGE_CONTENT_TYPES);
export const donationImageUrlSchema = z
  .string()
  .trim()
  .url()
  .superRefine((value, context) => {
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      return;
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      context.addIssue({ code: "custom", message: "Donation image URLs must use http or https" });
    }
    if (parsed.username || parsed.password) {
      context.addIssue({
        code: "custom",
        message: "Donation image URLs cannot contain credentials",
      });
    }
  });

export const donationPublisherSchema = z
  .object({
    publisherCommunityId: optionalId,
    publisherTeamId: optionalId,
    publisherAthletesCommunityId: optionalId,
  })
  .strict()
  .superRefine((publisher, context) => {
    if (
      [
        publisher.publisherCommunityId,
        publisher.publisherTeamId,
        publisher.publisherAthletesCommunityId,
      ].filter((value) => value !== undefined && value !== null).length > 1
    ) {
      context.addIssue({ code: "custom", message: "A Donation may have one official publisher" });
    }
  });

export const donationAudienceSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.literal("PUBLIC") }).strict(),
  z.object({ scope: z.literal("HOOMA_COMMUNITY"), communityId: id }).strict(),
  z.object({ scope: z.literal("ATHLETES_COMMUNITY"), athletesCommunityId: id }).strict(),
]);

export const donationOfferCreateSchema = z
  .object({
    publisher: donationPublisherSchema.default({}),
    audience: donationAudienceSchema,
    donationType: helpRequestTypeSchema,
    sport: athletesSportSchema.optional().nullable(),
    subcategoryId: id,
    needId: id,
    title: z.string().trim().min(3).max(120),
    description: z.string().trim().min(10).max(1200),
    quantityOffered: z.number().int().positive().max(1000),
    sizeLabel: optionalText(40),
    condition: donationItemConditionSchema,
    placeId: optionalId,
    city: optionalText(100),
    houma: optionalText(100),
    fullAddress: optionalText(240),
    locationNote: optionalText(240),
    expiresAt: z.string().datetime().optional().nullable(),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.donationType === "SPORT" && !input.sport) {
      context.addIssue({
        code: "custom",
        path: ["sport"],
        message: "Sport Donations require a sport",
      });
    }
    if (input.donationType === "COMMUNITY" && input.sport) {
      context.addIssue({
        code: "custom",
        path: ["sport"],
        message: "Community Donations do not use a sport",
      });
    }
  });

export const donationListQuerySchema = z.object({
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  donationType: helpRequestTypeSchema.optional(),
  sport: athletesSportSchema.optional(),
  subcategoryId: id.optional(),
  needId: id.optional(),
  city: z.string().trim().min(1).max(100).optional(),
  houma: z.string().trim().min(1).max(100).optional(),
  q: searchText(120),
});

export const donationClaimCreateSchema = z
  .object({
    quantity: z.number().int().positive().max(1000),
    message: z.string().trim().min(1).max(1000),
  })
  .strict();

export const donationImageExternalInputSchema = z.object({ url: donationImageUrlSchema }).strict();
export const donationImageReorderSchema = z
  .object({ imageIds: z.array(id).min(1).max(DONATION_IMAGE_MAX_COUNT) })
  .strict()
  .superRefine(({ imageIds }, context) => {
    if (new Set(imageIds).size !== imageIds.length) {
      context.addIssue({ code: "custom", path: ["imageIds"], message: "Image IDs must be unique" });
    }
  });
export const donationImageCleanupPayloadSchema = z
  .object({
    donationOfferId: id,
    imageId: id,
    objectKey: z.string().trim().min(1),
    sortOrder: z
      .number()
      .int()
      .min(0)
      .max(DONATION_IMAGE_MAX_COUNT - 1)
      .optional(),
  })
  .strict();
export const donationImageDeliverySchema = z.object({
  contentUrl: z.string().url(),
  expiresAt: z.string().datetime().nullable(),
});

const presentationSchema = z.object({
  displayName: z.string(),
  username: z.string(),
  photoUrl: z.string().nullable(),
});
export const donationImageSchema = z.object({
  id,
  sortOrder: z
    .number()
    .int()
    .min(0)
    .max(DONATION_IMAGE_MAX_COUNT - 1),
  source: donationImageSourceSchema,
  contentType: donationImageContentTypeSchema.nullable(),
  sizeBytes: z.number().int().positive().nullable(),
  updatedAt: z.string().datetime(),
});
export const donationOfferSchema = z.object({
  id,
  createdByUserId: id,
  publisherCommunityId: id.nullable(),
  publisherTeamId: id.nullable(),
  publisherAthletesCommunityId: id.nullable(),
  audienceScope: helpAudienceScopeSchema,
  audienceCommunityId: id.nullable(),
  audienceAthletesCommunityId: id.nullable(),
  donationType: helpRequestTypeSchema,
  sport: athletesSportSchema.nullable(),
  subcategoryId: id,
  needId: id,
  title: z.string().min(3).max(120),
  description: z.string().min(10).max(1200),
  quantityOffered: z.number().int().positive(),
  availableQuantity: z.number().int().min(0),
  sizeLabel: z.string().nullable(),
  condition: donationItemConditionSchema,
  placeId: id.nullable(),
  city: z.string().nullable(),
  houma: z.string().nullable(),
  locationNote: z.string().nullable(),
  donor: presentationSchema.nullable(),
  taxonomy: z
    .object({
      donationType: helpRequestTypeSchema,
      sport: athletesSportSchema.nullable(),
      sportLabel: z.string().nullable(),
      subcategory: z.object({ id, slug: z.string(), label: z.string() }),
      need: z.object({ id, slug: z.string(), label: z.string(), kind: helpTaxonomyNeedKindSchema }),
    })
    .nullable(),
  images: z.array(donationImageSchema).max(DONATION_IMAGE_MAX_COUNT),
  status: donationOfferStatusSchema,
  expiresAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});
export const donationClaimSchema = z.object({
  id,
  donationOfferId: id,
  claimantUserId: id,
  quantity: z.number().int().positive(),
  message: z.string().min(1).max(1000),
  status: donationClaimStatusSchema,
  claimant: presentationSchema.optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  acceptedAt: z.string().datetime().nullable(),
  declinedAt: z.string().datetime().nullable(),
  withdrawnAt: z.string().datetime().nullable(),
  fulfilledAt: z.string().datetime().nullable(),
});
export const donationOfferListSchema = z.object({
  items: z.array(donationOfferSchema),
  nextCursor: id.nullable(),
});
export const donationClaimListSchema = z.object({ items: z.array(donationClaimSchema) });
export const donationPickupSchema = z.object({ fullAddress: z.string().nullable() });

export type DonationItemCondition = z.infer<typeof donationItemConditionSchema>;
export type DonationOfferStatus = z.infer<typeof donationOfferStatusSchema>;
export type DonationClaimStatus = z.infer<typeof donationClaimStatusSchema>;
export type DonationImageSource = z.infer<typeof donationImageSourceSchema>;
export type DonationImageContentType = z.infer<typeof donationImageContentTypeSchema>;
export type DonationOfferCreateInput = z.infer<typeof donationOfferCreateSchema>;
export type DonationListQuery = z.infer<typeof donationListQuerySchema>;
export type DonationClaimCreateInput = z.infer<typeof donationClaimCreateSchema>;
export type DonationImageExternalInput = z.infer<typeof donationImageExternalInputSchema>;
export type DonationImageReorderInput = z.infer<typeof donationImageReorderSchema>;
export type DonationImage = z.infer<typeof donationImageSchema>;
export type DonationImageDelivery = z.infer<typeof donationImageDeliverySchema>;
export type DonationOffer = z.infer<typeof donationOfferSchema>;
export type DonationOfferList = z.infer<typeof donationOfferListSchema>;
export type DonationClaim = z.infer<typeof donationClaimSchema>;
export type DonationClaimList = z.infer<typeof donationClaimListSchema>;
export type DonationPickup = z.infer<typeof donationPickupSchema>;
