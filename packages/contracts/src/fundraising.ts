import { z } from "zod";
import { cashCurrencySchema } from "./money.js";
import { helpAudienceScopeSchema } from "./help.js";

const id = z.string().trim().min(1);
const nullableText = (max: number) => z.string().trim().min(1).max(max).nullable().optional();
const minorAmount = z.number().int().positive().max(2_000_000_000);
const optionalSearch = (max: number) =>
  z.preprocess(
    (value) => (typeof value === "string" ? value.trim() || undefined : value),
    z.string().min(1).max(max).optional(),
  );

export const FUNDRAISER_COVER_CONTENT_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export const FUNDRAISER_COVER_MAX_BYTES = 5 * 1024 * 1024;
export const FUNDRAISER_COVER_RECONCILE_TOPIC = "fundraising.cover.reconcile-object";
export const fundraiserCoverContentTypeSchema = z.enum(FUNDRAISER_COVER_CONTENT_TYPES);
export const fundraiserCoverCleanupPayloadSchema = z
  .object({
    fundraiserId: z.string().trim().min(1),
    mediaId: z.string().trim().min(1),
    objectKey: z.string().trim().min(1),
  })
  .strict();
export const fundraiserCoverDeliverySchema = z.object({
  contentUrl: z.string().url(),
  expiresAt: z.string().datetime().nullable(),
});

export const FUNDRAISER_CATEGORIES = [
  "EQUIPMENT_GEAR",
  "INFRASTRUCTURE",
  "EVENTS",
  "TRAVEL",
  "OTHER",
] as const;

export const fundraiserCategorySchema = z.enum(FUNDRAISER_CATEGORIES);
export const fundraiserStatusSchema = z.enum([
  "ACTIVE",
  "PAUSED",
  "COMPLETED",
  "CANCELLED",
  "EXPIRED",
]);
export const fundraiserContributionMethodSchema = z.enum(["CASH", "CRYPTO"]);
export const fundraiserContributionStatusSchema = z.enum(["PENDING", "CONFIRMED", "VOIDED"]);
export const fundraiserContributionEventTypeSchema = z.enum(["CREATED", "CONFIRMED", "VOIDED"]);
export const fundraiserSupporterVisibilitySchema = z.enum(["PUBLIC", "ANONYMOUS"]);

export const fundraiserPublisherSchema = z
  .object({
    publisherCommunityId: id.nullable().optional(),
    publisherTeamId: id.nullable().optional(),
    publisherAthletesCommunityId: id.nullable().optional(),
  })
  .strict()
  .superRefine((publisher, context) => {
    const count = [
      publisher.publisherCommunityId,
      publisher.publisherTeamId,
      publisher.publisherAthletesCommunityId,
    ].filter((value) => value !== undefined && value !== null).length;
    if (count > 1) {
      context.addIssue({ code: "custom", message: "A Fundraiser may have one official publisher" });
    }
  });

export const fundraiserAudienceSchema = z.discriminatedUnion("scope", [
  z.object({ scope: z.literal("PUBLIC") }).strict(),
  z.object({ scope: z.literal("HOOMA_COMMUNITY"), communityId: id }).strict(),
  z.object({ scope: z.literal("ATHLETES_COMMUNITY"), athletesCommunityId: id }).strict(),
]);

export const fundraiserCryptoDestinationSchema = z
  .object({
    network: z.string().trim().min(2).max(60),
    tokenCode: z
      .string()
      .trim()
      .min(2)
      .max(20)
      .regex(/^[A-Za-z0-9._-]+$/),
    address: z.string().trim().min(8).max(180),
    memo: nullableText(120),
  })
  .strict();

export const fundraiserCreateSchema = z
  .object({
    publisher: fundraiserPublisherSchema.default({}),
    audience: fundraiserAudienceSchema,
    category: fundraiserCategorySchema,
    title: z.string().trim().min(3).max(120),
    summary: z.string().trim().min(10).max(240),
    description: z.string().trim().min(20).max(5000),
    goalAmountMinor: minorAmount,
    currency: cashCurrencySchema,
    deadline: z.string().datetime().nullable().optional(),
    cryptoDestination: fundraiserCryptoDestinationSchema.nullable().optional(),
  })
  .strict();

export const fundraiserUpdateInputSchema = z
  .object({
    category: fundraiserCategorySchema.optional(),
    title: z.string().trim().min(3).max(120).optional(),
    summary: z.string().trim().min(10).max(240).optional(),
    description: z.string().trim().min(20).max(5000).optional(),
    goalAmountMinor: minorAmount.optional(),
    deadline: z.string().datetime().nullable().optional(),
    cryptoDestination: fundraiserCryptoDestinationSchema.nullable().optional(),
  })
  .strict()
  .refine((input) => Object.keys(input).length > 0, "At least one campaign field is required");

export const fundraiserListQuerySchema = z.object({
  cursor: id.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(24),
  category: fundraiserCategorySchema.optional(),
  q: optionalSearch(120),
});

export const fundraiserContributionCreateSchema = z
  .object({
    method: fundraiserContributionMethodSchema,
    amountMinor: minorAmount,
    visibility: fundraiserSupporterVisibilitySchema.default("ANONYMOUS"),
    idempotencyKey: z.string().trim().min(8).max(120),
    cryptoReference: nullableText(180),
  })
  .strict()
  .superRefine((input, context) => {
    if (input.method === "CASH" && input.cryptoReference) {
      context.addIssue({
        code: "custom",
        path: ["cryptoReference"],
        message: "Cash contributions cannot include a Crypto transaction reference",
      });
    }
  });

export const fundraiserContributionTransitionSchema = z
  .object({ reason: z.string().trim().min(3).max(500) })
  .strict();

export const fundraiserUpdateCreateSchema = z
  .object({
    title: z.string().trim().min(3).max(120),
    body: z.string().trim().min(10).max(3000),
  })
  .strict();

export const fundraiserStatusUpdateSchema = z.object({ status: fundraiserStatusSchema }).strict();

export const fundraiserCampaignSchema = z.object({
  id,
  publisherCommunityId: id.nullable(),
  publisherTeamId: id.nullable(),
  publisherAthletesCommunityId: id.nullable(),
  audienceScope: helpAudienceScopeSchema,
  audienceCommunityId: id.nullable(),
  audienceAthletesCommunityId: id.nullable(),
  category: fundraiserCategorySchema,
  title: z.string(),
  summary: z.string(),
  description: z.string(),
  goalAmountMinor: z.number().int().positive(),
  raisedAmountMinor: z.number().int().nonnegative(),
  currency: cashCurrencySchema,
  status: fundraiserStatusSchema,
  publisherLabel: z.string().nullable(),
  audienceLabel: z.string().nullable(),
  viewerCanManage: z.boolean(),
  deadline: z.string().datetime().nullable(),
  cryptoDestination: fundraiserCryptoDestinationSchema.nullable(),
  cover: z
    .object({ id, contentType: z.string().nullable(), sizeBytes: z.number().int().positive() })
    .nullable(),
  organizer: z
    .object({ displayName: z.string(), username: z.string(), photoUrl: z.string().nullable() })
    .nullable(),
  supporterCount: z.number().int().nonnegative(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const fundraiserSupporterSchema = z.object({
  displayName: z.string(),
  username: z.string().nullable(),
  photoUrl: z.string().nullable(),
  amountMinor: z.number().int().positive(),
  currency: cashCurrencySchema,
  method: fundraiserContributionMethodSchema,
  confirmedAt: z.string().datetime(),
});

export const fundraiserContributionSchema = z.object({
  id,
  fundraiserId: id,
  amountMinor: z.number().int().positive(),
  currency: cashCurrencySchema,
  method: fundraiserContributionMethodSchema,
  status: fundraiserContributionStatusSchema,
  visibility: fundraiserSupporterVisibilitySchema,
  cryptoReference: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  confirmedAt: z.string().datetime().nullable(),
  voidedAt: z.string().datetime().nullable(),
  supporter: z
    .object({ displayName: z.string(), username: z.string(), photoUrl: z.string().nullable() })
    .nullable()
    .optional(),
  events: z
    .array(
      z.object({
        id,
        eventType: fundraiserContributionEventTypeSchema,
        fromStatus: fundraiserContributionStatusSchema.nullable(),
        toStatus: fundraiserContributionStatusSchema,
        actorUserId: id,
        reason: z.string().nullable(),
        createdAt: z.string().datetime(),
      }),
    )
    .optional(),
});

export const fundraiserUpdateSchema = z.object({
  id,
  fundraiserId: id,
  authorUserId: id,
  title: z.string(),
  body: z.string(),
  createdAt: z.string().datetime(),
  author: z
    .object({ displayName: z.string(), username: z.string(), photoUrl: z.string().nullable() })
    .nullable()
    .optional(),
});

export const fundraiserListSchema = z.object({
  items: z.array(fundraiserCampaignSchema),
  nextCursor: id.nullable(),
});

export const fundraiserDetailSchema = z.object({
  campaign: fundraiserCampaignSchema,
  supporters: z.array(fundraiserSupporterSchema),
  updates: z.array(fundraiserUpdateSchema),
});

export const fundraiserContributionListSchema = z.object({
  items: z.array(fundraiserContributionSchema),
});

export type FundraiserCategory = z.infer<typeof fundraiserCategorySchema>;
export type FundraiserStatus = z.infer<typeof fundraiserStatusSchema>;
export type FundraiserContributionMethod = z.infer<typeof fundraiserContributionMethodSchema>;
export type FundraiserContributionStatus = z.infer<typeof fundraiserContributionStatusSchema>;
export type FundraiserCreateInput = z.infer<typeof fundraiserCreateSchema>;
export type FundraiserUpdateInput = z.infer<typeof fundraiserUpdateInputSchema>;
export type FundraiserContributionCreateInput = z.infer<typeof fundraiserContributionCreateSchema>;
export type FundraiserListQuery = z.infer<typeof fundraiserListQuerySchema>;
export type FundraiserList = z.infer<typeof fundraiserListSchema>;
export type FundraiserUpdateCreateInput = z.infer<typeof fundraiserUpdateCreateSchema>;
export type FundraiserCoverContentType = z.infer<typeof fundraiserCoverContentTypeSchema>;
export type FundraiserCoverDelivery = z.infer<typeof fundraiserCoverDeliverySchema>;
export type FundraiserCampaign = z.infer<typeof fundraiserCampaignSchema>;
export type FundraiserDetail = z.infer<typeof fundraiserDetailSchema>;
export type FundraiserContribution = z.infer<typeof fundraiserContributionSchema>;
export type FundraiserUpdate = z.infer<typeof fundraiserUpdateSchema>;
