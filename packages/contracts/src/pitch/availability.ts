import { z } from "zod";
import { footballFormatSchema } from "../football-format.js";
import { placeSubmissionOriginSchema } from "../places.js";
import { pitchRentalCurrencySchema } from "./profile.js";
import { pitchResourceSurfaceTypeSchema, pitchResourceEnvironmentSchema } from "./resources.js";
import { optionalSearchNumber } from "../pitch-primitives.js";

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

export const pitchAvailabilitySearchQuerySchema = z
  .object({
    // Effective directory classification remains available for existing clients.
    source: placeSubmissionOriginSchema.optional(),
    // Original submission provenance is independent of later verified ownership.
    submissionOrigin: placeSubmissionOriginSchema.optional(),
    placeId: z.string().trim().min(1).max(120).optional(),
    resourceId: z.string().trim().min(1).max(120).optional(),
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
    if (query.resourceId && query.cursor) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["cursor"],
        message: "A cursor cannot be combined with a selected resource",
      });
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
        directorySource: placeSubmissionOriginSchema.nullable(),
        hasActiveVerifiedOwnership: z.boolean(),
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

export type PitchAvailabilitySearchQuery = z.infer<typeof pitchAvailabilitySearchQuerySchema>;

export type PitchAvailableSlot = z.infer<typeof pitchAvailableSlotSchema>;

export type PitchAvailabilitySearchResult = z.infer<typeof pitchAvailabilitySearchResultSchema>;

export type PitchRentalQuoteRequest = z.infer<typeof pitchRentalQuoteRequestSchema>;

export type PitchRentalQuote = z.infer<typeof pitchRentalQuoteSchema>;
