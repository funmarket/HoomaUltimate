import { z } from "zod";
import { footballFormatSchema, type FootballFormatInput } from "./football-format.js";
import { cashCurrencySchema } from "./money.js";
import {
  PLACE_OWNER_IMAGE_LIMIT,
  placeSubmissionOriginSchema,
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

export const pitchWeekdaySchema = z.enum([
  "MONDAY",
  "TUESDAY",
  "WEDNESDAY",
  "THURSDAY",
  "FRIDAY",
  "SATURDAY",
  "SUNDAY",
]);
export const pitchResourceScheduleEntrySchema = z
  .object({
    weekday: pitchWeekdaySchema,
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
  })
  .strict()
  .refine((entry) => entry.endMinute > entry.startMinute, {
    message: "Schedule end must follow its start; represent overnight windows as two rows",
    path: ["endMinute"],
  });
export const pitchResourceScheduleReplaceSchema = z
  .array(pitchResourceScheduleEntrySchema)
  .max(28)
  .superRefine((entries, context) => {
    for (let leftIndex = 0; leftIndex < entries.length; leftIndex += 1) {
      const left = entries[leftIndex]!;
      for (let rightIndex = leftIndex + 1; rightIndex < entries.length; rightIndex += 1) {
        const right = entries[rightIndex]!;
        if (
          left.weekday === right.weekday &&
          left.startMinute < right.endMinute &&
          right.startMinute < left.endMinute
        ) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [rightIndex],
            message: "Schedule windows on the same weekday cannot overlap",
          });
        }
      }
    }
  });
export const pitchScheduleBlockReasonSchema = z.enum([
  "OWNER_BLOCK",
  "PHONE_RESERVATION",
  "MAINTENANCE",
  "PRIVATE_EVENT",
  "CLOSED",
]);
export const pitchScheduleBlockCreateSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    reason: pitchScheduleBlockReasonSchema,
    note: z.string().trim().max(1000).optional(),
  })
  .strict()
  .refine((block) => Date.parse(block.endsAt) > Date.parse(block.startsAt), {
    message: "Block end must follow its start",
    path: ["endsAt"],
  });
export const pitchRateRuleSchema = z
  .object({
    weekday: pitchWeekdaySchema,
    startMinute: z.number().int().min(0).max(1439),
    endMinute: z.number().int().min(1).max(1440),
    priceMinor: z.number().int().min(0).max(100_000_000),
  })
  .strict()
  .refine((rule) => rule.endMinute > rule.startMinute, {
    message: "Rate window end must follow its start",
    path: ["endMinute"],
  });
export const pitchRateRuleSetSchema = z
  .array(pitchRateRuleSchema)
  .max(28)
  .superRefine((rules, context) => {
    for (let leftIndex = 0; leftIndex < rules.length; leftIndex += 1) {
      const left = rules[leftIndex]!;
      for (let rightIndex = leftIndex + 1; rightIndex < rules.length; rightIndex += 1) {
        const right = rules[rightIndex]!;
        if (
          left.weekday === right.weekday &&
          left.startMinute < right.endMinute &&
          right.startMinute < left.endMinute
        ) {
          context.addIssue({
            code: z.ZodIssueCode.custom,
            path: [rightIndex],
            message: "Rate windows on the same weekday cannot overlap",
          });
        }
      }
    }
  });

const pitchSearchDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => {
    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year!, month! - 1, day!));
    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() + 1 === month &&
      date.getUTCDate() === day
    );
  }, "Date must be a real calendar date");
const pitchSearchMinuteSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/);
const pitchSearchEndMinuteSchema = z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/);
const optionalSearchNumber = (schema: z.ZodNumber) =>
  z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.coerce.number().pipe(schema).optional(),
  );

export const pitchAvailabilitySearchQuerySchema = z
  .object({
    source: placeSubmissionOriginSchema.optional(),
    placeId: z.string().trim().min(1).max(120).optional(),
    q: z.string().trim().min(1).max(120).optional(),
    city: z.string().trim().min(1).max(100).optional(),
    houma: z.string().trim().min(1).max(100).optional(),
    lat: optionalSearchNumber(z.number().min(-90).max(90)),
    lng: optionalSearchNumber(z.number().min(-180).max(180)),
    radiusKm: optionalSearchNumber(z.number().positive().max(500)),
    format: footballFormatSchema.optional(),
    surfaceType: pitchResourceSurfaceTypeSchema.optional(),
    environment: pitchResourceEnvironmentSchema.optional(),
    date: pitchSearchDateSchema,
    fromTime: pitchSearchMinuteSchema.optional(),
    toTime: pitchSearchEndMinuteSchema.optional(),
    cursor: z.string().trim().min(1).max(200).optional(),
    limit: optionalSearchNumber(z.number().int().min(1).max(100)).default(25),
  })
  .strict()
  .superRefine((query, context) => {
    const hasCoordinates =
      query.lat !== undefined || query.lng !== undefined || query.radiusKm !== undefined;
    if (
      hasCoordinates &&
      (query.lat === undefined || query.lng === undefined || query.radiusKm === undefined)
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lat"],
        message: "Latitude, longitude, and radius must be provided together",
      });
    }
    if ((query.fromTime === undefined) !== (query.toTime === undefined)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: [query.fromTime === undefined ? "fromTime" : "toTime"],
        message: "Both time-window boundaries are required together",
      });
    }
    if (query.fromTime && query.toTime) {
      const toMinute = (value: string) => {
        const [hour, minute] = value.split(":").map(Number);
        return hour! * 60 + minute!;
      };
      if (toMinute(query.toTime) <= toMinute(query.fromTime)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["toTime"],
          message: "End time must be later than start time",
        });
      }
    }
  });

export const pitchAvailableSlotSchema = z
  .object({
    resourceId: z.string().min(1),
    resourceName: z.string().min(1),
    format: footballFormatSchema,
    surfaceType: pitchResourceSurfaceTypeSchema,
    environment: pitchResourceEnvironmentSchema,
    floodlit: z.boolean(),
    slotDurationMinutes: z.number().int().positive(),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    localStart: pitchSearchMinuteSchema,
    localEnd: pitchSearchEndMinuteSchema,
    timeZone: z.string().min(1),
    hourlyRateMinor: z.number().int().nonnegative(),
    currency: pitchRentalCurrencySchema,
    place: z
      .object({
        id: z.string().min(1),
        slug: z.string().min(1),
        name: z.string().min(1),
        address: z.string(),
        city: z.string().nullable(),
        houma: z.string().nullable(),
        latitude: z.number().nullable(),
        longitude: z.number().nullable(),
        submissionOrigin: placeSubmissionOriginSchema.nullable(),
      })
      .strict(),
  })
  .strict();

export const pitchAvailabilitySearchResultSchema = z
  .object({
    items: z.array(pitchAvailableSlotSchema),
    nextCursor: z.string().nullable(),
  })
  .strict();

export const pitchRentalQuoteRequestSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),
    durationMinutes: z.number().int().min(1).max(1440),
  })
  .strict();
export const pitchRentalQuoteSchema = z
  .object({
    placeId: z.string().min(1),
    resourceId: z.string().min(1),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    durationMinutes: z.number().int().positive(),
    amountMinor: z.number().int().nonnegative(),
    currency: pitchRentalCurrencySchema,
    countryCode: z.string().regex(/^[A-Z]{2}$/),
    timeZone: z.string().min(1),
  })
  .strict();
export const PITCH_BOOKING_PRICE_CHANGED_CODE = "PITCH_BOOKING_PRICE_CHANGED" as const;
export const PITCH_BOOKING_QUOTE_REQUIRED_CODE = "PITCH_BOOKING_QUOTE_REQUIRED" as const;
export const pitchBookingPaymentMethodSchema = z.enum(["CASH", "PAY_BY_PHONE"]);
export const pitchBookingPaymentStatusSchema = z.enum(["NOT_REQUIRED", "UNPAID", "PAID"]);
export const pitchBookingPaymentConfirmedEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    actorUserId: z.string().min(1),
    bookingId: z.string().min(1),
    confirmedAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const pitchBookingCashExpiredEventSchema = z
  .object({
    recipientUserId: z.string().min(1),
    bookingId: z.string().min(1),
    expiredAt: z.string().datetime({ offset: true }),
  })
  .strict();
export const PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC = "pitch.booking.payment-confirmed";
export const PITCH_BOOKING_CASH_EXPIRED_TOPIC = "pitch.booking.cash-expired";
export const PITCH_SLOT_RELEASED_TOPIC = "pitch.slot.released";
export const pitchSlotReleasedEventSchema = z
  .object({
    resourceId: z.string().min(1),
    placeId: z.string().min(1),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    availableAt: z.string().datetime({ offset: true }),
    afterWatchId: z.string().min(1).optional(),
  })
  .strict();
export const pitchAvailabilityWatchCreateSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
  })
  .strict()
  .refine((watch) => Date.parse(watch.endsAt) > Date.parse(watch.startsAt), {
    message: "Watch end must follow its start",
    path: ["endsAt"],
  });
export const pitchAvailabilityWatchSummarySchema = z
  .object({
    id: z.string().min(1),
    resourceId: z.string().min(1),
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    expiresAt: z.string().datetime({ offset: true }),
    notifiedAt: z.string().datetime({ offset: true }).nullable(),
    cancelledAt: z.string().datetime({ offset: true }).nullable(),
    expiredAt: z.string().datetime({ offset: true }).nullable(),
  })
  .strict();
export const pitchBookingCreateSchema = pitchRentalQuoteRequestSchema
  .extend({
    idempotencyKey: z.string().uuid(),
    expectedAmountMinor: z.number().int().nonnegative().optional(),
    expectedCurrency: pitchRentalCurrencySchema.optional(),
    paymentMethod: pitchBookingPaymentMethodSchema.optional(),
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
export const pitchOwnerCalendarMonthQuerySchema = z
  .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) })
  .strict();
export const pitchOwnerCalendarDayQuerySchema = z
  .object({ date: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/) })
  .strict()
  .superRefine(({ date }, context) => {
    const [year, month, day] = date.split("-").map(Number);
    const parsed = new Date(Date.UTC(year!, month! - 1, day!));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["date"],
        message: "Calendar date is invalid",
      });
    }
  });
export const pitchOwnerCalendarDaySummarySchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    availableCount: z.number().int().nonnegative(),
    reservedCount: z.number().int().nonnegative(),
    reservedUnpaidCount: z.number().int().nonnegative(),
    reservedPaidCount: z.number().int().nonnegative(),
    confirmedFreeCount: z.number().int().nonnegative(),
    completedCount: z.number().int().nonnegative(),
    blockedCount: z.number().int().nonnegative(),
    closed: z.boolean(),
  })
  .strict();
export const pitchOwnerCalendarMonthSchema = z
  .object({
    resourceId: z.string().min(1),
    resourceName: z.string().min(1),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    timeZone: z.string().min(1).nullable(),
    bookable: z.boolean(),
    unavailableReason: z
      .enum(["PITCH_NOT_APPROVED", "RESOURCE_ARCHIVED", "SETUP_INCOMPLETE"])
      .nullable(),
    days: z.array(pitchOwnerCalendarDaySummarySchema).max(31),
  })
  .strict();
export const pitchOwnerCalendarSlotSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("AVAILABLE"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      status: z.literal("RESERVED"),
      bookingId: z.string().min(1),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      amountMinor: z.number().int().nonnegative(),
      currency: pitchRentalCurrencySchema,
      paymentStatus: z.enum(["UNPAID", "PAID"]),
    })
    .strict(),
  z
    .object({
      status: z.literal("CONFIRMED_FREE"),
      bookingId: z.string().min(1),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      status: z.literal("COMPLETED"),
      bookingId: z.string().min(1),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      amountMinor: z.number().int().nonnegative(),
      currency: pitchRentalCurrencySchema,
    })
    .strict(),
  z
    .object({
      status: z.literal("BLOCKED"),
      blockId: z.string().min(1),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      reason: z.string().nullable(),
    })
    .strict(),
  z.object({ status: z.literal("CLOSED") }).strict(),
]);
export const pitchOwnerCalendarDaySchema = z
  .object({
    resourceId: z.string().min(1),
    resourceName: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeZone: z.string().min(1).nullable(),
    bookable: z.boolean(),
    unavailableReason: z
      .enum(["PITCH_NOT_APPROVED", "RESOURCE_ARCHIVED", "SETUP_INCOMPLETE"])
      .nullable(),
    slots: z.array(pitchOwnerCalendarSlotSchema).max(1500),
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
export const pitchResourcePricingUpdateSchema = z
  .object({
    baseRateMinor: z.number().int().min(0).max(100_000_000).nullable(),
    currency: cashCurrencySchema.nullable(),
    rules: pitchRateRuleSetSchema,
  })
  .strict()
  .refine(
    (pricing) =>
      (pricing.baseRateMinor === null && pricing.currency === null && pricing.rules.length === 0) ||
      (pricing.baseRateMinor !== null && pricing.currency !== null),
    "A base hourly rate and currency must be set or cleared together; rules require a base rate",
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
export type PitchWeekday = z.infer<typeof pitchWeekdaySchema>;
export type PitchResourceScheduleEntry = z.infer<typeof pitchResourceScheduleEntrySchema>;
export type PitchScheduleBlockReason = z.infer<typeof pitchScheduleBlockReasonSchema>;
export type PitchScheduleBlockCreateInput = z.infer<typeof pitchScheduleBlockCreateSchema>;
export type PitchRateRule = z.infer<typeof pitchRateRuleSchema>;
export type PitchAvailabilitySearchQuery = z.infer<typeof pitchAvailabilitySearchQuerySchema>;
export type PitchAvailableSlot = z.infer<typeof pitchAvailableSlotSchema>;
export type PitchAvailabilitySearchResult = z.infer<typeof pitchAvailabilitySearchResultSchema>;
export type PitchRentalQuoteRequest = z.infer<typeof pitchRentalQuoteRequestSchema>;
export type PitchRentalQuote = z.infer<typeof pitchRentalQuoteSchema>;
export type PitchBookingCreateInput = z.infer<typeof pitchBookingCreateSchema>;
export type PitchBookingStatus = z.infer<typeof pitchBookingStatusSchema>;
export type PitchBookingPaymentMethod = z.infer<typeof pitchBookingPaymentMethodSchema>;
export type PitchBookingPaymentStatus = z.infer<typeof pitchBookingPaymentStatusSchema>;
export type PitchAvailabilityWatchCreateInput = z.infer<typeof pitchAvailabilityWatchCreateSchema>;
export type PitchAvailabilityWatchSummary = z.infer<typeof pitchAvailabilityWatchSummarySchema>;
export type PitchBookingSummary = z.infer<typeof pitchBookingSummarySchema>;
export type PitchBookingHistoryQuery = z.infer<typeof pitchBookingHistoryQuerySchema>;
export type PitchOwnerCalendarMonth = z.infer<typeof pitchOwnerCalendarMonthSchema>;
export type PitchOwnerCalendarDay = z.infer<typeof pitchOwnerCalendarDaySchema>;
export type PitchOwnerCalendarDaySummary = z.infer<typeof pitchOwnerCalendarDaySummarySchema>;
export type PitchOwnerCalendarSlot = z.infer<typeof pitchOwnerCalendarSlotSchema>;
export type PitchBookingReadItem = z.infer<typeof pitchBookingReadItemSchema>;
export type PitchBookingReadPage = z.infer<typeof pitchBookingReadPageSchema>;
export type PitchResourcePricingUpdateInput = z.infer<typeof pitchResourcePricingUpdateSchema>;
export type PitchResourcePricingSummary = {
  readonly baseRateMinor: number | null;
  readonly currency: PitchRentalCurrency | null;
  readonly rules: readonly (PitchRateRule & { readonly id: string })[];
};
export type PitchResourceScheduleSummary = PitchResourceScheduleEntry & {
  readonly id: string;
  readonly createdAt: string;
  readonly updatedAt: string;
};
export type PitchScheduleBlockSummary = {
  readonly id: string;
  readonly startsAt: string;
  readonly endsAt: string;
  readonly reason: PitchScheduleBlockReason;
  readonly note: string | null;
  readonly cancelledAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
};
export type PitchResourceSummary = {
  readonly id: string;
  readonly name: string;
  readonly format: FootballFormatInput;
  readonly surfaceType: PitchResourceSurfaceType;
  readonly environment: PitchResourceEnvironment;
  readonly floodlit: boolean;
  readonly slotDurationMinutes: number;
  readonly baseRateMinor: number | null;
  readonly currency: PitchRentalCurrency | null;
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
  readonly resourcePricing?: {
    readonly activeResourceCount: number;
    readonly rates: readonly {
      readonly resourceId: string;
      readonly name: string;
      readonly amountMinor: number;
      readonly currency: PitchRentalCurrency;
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
