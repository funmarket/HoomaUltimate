import { z } from "zod";
import { footballFormatSchema } from "../football-format.js";
import { pitchRentalCurrencySchema } from "./profile.js";
import { pitchResourceSurfaceTypeSchema, pitchResourceEnvironmentSchema } from "./resources.js";
import { pitchRentalQuoteRequestSchema } from "./availability.js";
import { optionalSearchNumber } from "../pitch-primitives.js";

export const pitchBookingPaymentMethodSchema = z.enum(["CASH", "PAY_BY_PHONE"]);

export const pitchBookingPaymentStatusSchema = z.enum(["NOT_REQUIRED", "UNPAID", "PAID"]);

const PITCH_CALLBACK_PHONE_MESSAGE = "Enter a phone number the venue can call you on";

/** Callback phone: separators are stripped, then 7–15 digits with an optional leading "+". */
export const pitchCallbackPhoneSchema = z
  .string()
  .trim()
  .max(30, PITCH_CALLBACK_PHONE_MESSAGE)
  .transform((value) => value.replace(/[\s().-]/g, ""))
  .pipe(z.string().regex(/^\+?[0-9]{7,15}$/, PITCH_CALLBACK_PHONE_MESSAGE));

export const PITCH_BOOKING_PRICE_CHANGED_CODE = "PITCH_BOOKING_PRICE_CHANGED" as const;
export const PITCH_BOOKING_QUOTE_REQUIRED_CODE = "PITCH_BOOKING_QUOTE_REQUIRED" as const;

export const pitchBookingCreateSchema = pitchRentalQuoteRequestSchema
  .extend({
    idempotencyKey: z.string().uuid(),
    callbackPhone: pitchCallbackPhoneSchema,
    paymentMethod: pitchBookingPaymentMethodSchema.optional(),
    expectedAmountMinor: z.number().int().nonnegative().optional(),
    expectedCurrency: pitchRentalCurrencySchema.optional(),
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
    confirmedAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();

export const pitchBookingHistoryQuerySchema = z
  .object({
    cursor: z.string().trim().min(1).max(200).optional(),
    limit: optionalSearchNumber(z.number().int().min(1).max(50)).default(20),
  })
  .strict();

/**
 * The owner's reservation read for one Place. `awaiting` is the actionable queue (ACTIVE and not
 * yet confirmed, oldest first); `other` is everything else (newest start first). Without a view
 * the full history is returned as before.
 */
export const pitchPlaceBookingQuerySchema = pitchBookingHistoryQuerySchema
  .extend({ view: z.enum(["awaiting", "other"]).optional() })
  .strict();

export const pitchAwaitingSummarySchema = z
  .object({ awaitingCount: z.number().int().nonnegative() })
  .strict();

export const pitchBookingActionSchema = z.enum([
  "CONFIRM_BOOKING",
  "CANCEL_BOOKING",
  "MARK_PAID",
  "MARK_NO_SHOW",
  "WITHDRAW_NO_SHOW",
  "FIND_PLAYERS",
]);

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
    confirmedAt: z.string().datetime({ offset: true }).nullable(),
    cancelReason: z.string().nullable(),
    cancelledByRole: z.enum(["CUSTOMER", "OWNER"]).nullable(),
    noShowAt: z.string().datetime({ offset: true }).nullable(),
    playEventId: z.string().min(1).nullable(),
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
    allowedActions: z.array(pitchBookingActionSchema).max(6),
  })
  .strict();

export const pitchBookingReadItemSchema = z.discriminatedUnion("viewerRole", [
  pitchBookingReadCommonSchema.extend({
    viewerRole: z.literal("CUSTOMER"),
    customer: z.null(),
    callbackPhone: z.string().nullable(),
  }),
  pitchBookingReadCommonSchema.extend({
    viewerRole: z.literal("OWNER"),
    callbackPhone: z.string().nullable(),
    /** The customer's active no-show warning, visible only to the venue owner. */
    customerNoShowWarning: z
      .object({ expiresAt: z.string().datetime({ offset: true }) })
      .strict()
      .nullable(),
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

/** A customer's own warning shown on the reservation form; never public. */
export const pitchCustomerStandingSchema = z
  .object({
    noShowWarning: z
      .object({
        reason: z.literal("PREVIOUS_NO_SHOW"),
        issuedAt: z.string().datetime({ offset: true }),
        expiresAt: z.string().datetime({ offset: true }),
      })
      .strict()
      .nullable(),
  })
  .strict();
export type PitchCustomerStanding = z.infer<typeof pitchCustomerStandingSchema>;

export type PitchBookingCreateInput = z.infer<typeof pitchBookingCreateSchema>;

export type PitchBookingStatus = z.infer<typeof pitchBookingStatusSchema>;

export type PitchBookingPaymentMethod = z.infer<typeof pitchBookingPaymentMethodSchema>;

export type PitchBookingPaymentStatus = z.infer<typeof pitchBookingPaymentStatusSchema>;

export type PitchBookingSummary = z.infer<typeof pitchBookingSummarySchema>;

export type PitchPlaceBookingQuery = z.infer<typeof pitchPlaceBookingQuerySchema>;

export type PitchAwaitingSummary = z.infer<typeof pitchAwaitingSummarySchema>;

export type PitchBookingHistoryQuery = z.infer<typeof pitchBookingHistoryQuerySchema>;

export type PitchBookingReadItem = z.infer<typeof pitchBookingReadItemSchema>;

export type PitchBookingReadPage = z.infer<typeof pitchBookingReadPageSchema>;

export const pitchBookingCancelSchema = z
  .object({ reason: z.string().trim().min(1).max(100).optional() })
  .strict();
export type PitchBookingCancelInput = z.infer<typeof pitchBookingCancelSchema>;
