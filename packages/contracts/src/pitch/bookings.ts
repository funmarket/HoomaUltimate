import { z } from "zod";
import { footballFormatSchema } from "../football-format.js";
import { pitchRentalCurrencySchema } from "./profile.js";
import { pitchResourceSurfaceTypeSchema, pitchResourceEnvironmentSchema } from "./resources.js";
import { pitchRentalQuoteRequestSchema, pitchRentalQuoteSchema } from "./availability.js";
import { optionalSearchNumber } from "../pitch-primitives.js";

export const pitchBookingPaymentMethodSchema = z.enum(["CASH", "PAY_BY_PHONE"]);

export const pitchBookingPaymentStatusSchema = z.enum(["NOT_REQUIRED", "UNPAID", "PAID"]);

export const PITCH_BOOKING_PRICE_CHANGED_CODE = "PITCH_BOOKING_PRICE_CHANGED" as const;
export const PITCH_BOOKING_QUOTE_REQUIRED_CODE = "PITCH_BOOKING_QUOTE_REQUIRED" as const;

export const pitchBookingSessionExpectationSchema = pitchRentalQuoteSchema.pick({
  endsAt: true,
  timeZone: true,
});

export const pitchBookingCreateSchema = pitchRentalQuoteRequestSchema
  .extend({
    idempotencyKey: z.string().uuid(),
    paymentMethod: pitchBookingPaymentMethodSchema.optional(),
    expectedAmountMinor: z.number().int().nonnegative().optional(),
    expectedCurrency: pitchRentalCurrencySchema.optional(),
    expectedSession: pitchBookingSessionExpectationSchema.optional(),
  })
  .strict()
  .superRefine((input, context) => {
    if ((input.expectedAmountMinor === undefined) !== (input.expectedCurrency === undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [
          input.expectedAmountMinor === undefined ? "expectedAmountMinor" : "expectedCurrency",
        ],
        message: "Expected amount and currency must be provided together",
      });
    }
  });

export const pitchBookingStatusSchema = z.enum(["ACTIVE", "CANCELLED", "COMPLETED"]);

export const pitchBookingSummarySchema = z
  .object({
    id: z.string().min(1),
    resourceId: z.string().min(1),
    placeId: z.string().min(1),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    durationMinutes: z.number().int().positive(),
    quotedPriceMinor: z.number().int().nonnegative(),
    quotedCurrency: pitchRentalCurrencySchema,
    paymentMethod: pitchBookingPaymentMethodSchema.nullable(),
    paymentStatus: pitchBookingPaymentStatusSchema,
    status: pitchBookingStatusSchema,
    createdAt: z.string().datetime({ offset: true }),
  })
  .strict();

export const pitchBookingHistoryQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(200).optional(),
    limit: optionalSearchNumber(z.number().int().min(1).max(50)).default(20),
  })
  .strict();

const pitchBookingReadCommonSchema = z
  .object({
    id: z.string().min(1),
    status: pitchBookingStatusSchema,
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    durationMinutes: z.number().int().positive(),
    quotedPriceMinor: z.number().int().nonnegative(),
    quotedCurrency: pitchRentalCurrencySchema,
    paymentMethod: pitchBookingPaymentMethodSchema.nullable(),
    paymentStatus: pitchBookingPaymentStatusSchema,
    createdAt: z.string().datetime({ offset: true }),
    resource: z
      .object({
        id: z.string().min(1),
        name: z.string().min(1),
        format: footballFormatSchema,
        surfaceType: pitchResourceSurfaceTypeSchema,
        environment: pitchResourceEnvironmentSchema,
        floodlit: z.boolean(),
      })
      .strict(),
    place: z
      .object({
        id: z.string().min(1),
        slug: z.string().min(1),
        name: z.string().min(1),
        address: z.string(),
        city: z.string().nullable(),
        houma: z.string().nullable(),
        countryCode: z.string().nullable(),
        timeZone: z.string().nullable(),
        latitude: z.number().nullable(),
        longitude: z.number().nullable(),
        phone: z.string().nullable(),
        websiteUrl: z.string().nullable(),
        email: z.string().nullable(),
      })
      .strict(),
    allowedActions: z.array(z.enum(["CANCEL_BOOKING", "MARK_PAID", "FIND_PLAYERS"])).max(3),
  })
  .strict();

export const pitchBookingReadItemSchema = z.discriminatedUnion("viewerRole", [
  pitchBookingReadCommonSchema.extend({ viewerRole: z.literal("CUSTOMER"), customer: z.null() }),
  pitchBookingReadCommonSchema.extend({
    viewerRole: z.literal("OWNER"),
    customer: z
      .object({
        username: z.string().nullable(),
        displayName: z.string().nullable(),
        photoUrl: z.string().nullable(),
      })
      .strict()
      .nullable(),
  }),
]);

export const pitchBookingReadPageSchema = z
  .object({
    items: z.array(pitchBookingReadItemSchema),
    nextCursor: z.string().nullable(),
  })
  .strict();

export type PitchBookingCreateInput = z.infer<typeof pitchBookingCreateSchema>;

export type PitchBookingStatus = z.infer<typeof pitchBookingStatusSchema>;

export type PitchBookingPaymentMethod = z.infer<typeof pitchBookingPaymentMethodSchema>;

export type PitchBookingPaymentStatus = z.infer<typeof pitchBookingPaymentStatusSchema>;

export type PitchBookingSummary = z.infer<typeof pitchBookingSummarySchema>;

export type PitchBookingHistoryQuery = z.infer<typeof pitchBookingHistoryQuerySchema>;

export type PitchBookingReadItem = z.infer<typeof pitchBookingReadItemSchema>;

export type PitchBookingReadPage = z.infer<typeof pitchBookingReadPageSchema>;
