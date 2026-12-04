import { z } from "zod";
import { pitchRentalCurrencySchema } from "./profile.js";

const venueDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const PITCH_PUBLIC_AVAILABILITY_MAX_DAYS = 14;

export const pitchPublicAvailabilityQuerySchema = z
  .object({
    from: venueDateSchema,
    days: z.coerce.number().int().min(1).max(PITCH_PUBLIC_AVAILABILITY_MAX_DAYS).default(7),
  })
  .strict()
  .superRefine(({ from }, context) => {
    const [year, month, day] = from.split("-").map(Number);
    const parsed = new Date(Date.UTC(year!, month! - 1, day!));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() + 1 !== month ||
      parsed.getUTCDate() !== day
    ) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["from"],
        message: "Calendar date is invalid",
      });
    }
  });

export const pitchPublicAvailableSlotSchema = z
  .object({
    startsAt: z.string().datetime({ offset: true }),
    endsAt: z.string().datetime({ offset: true }),
    localStart: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
    localEnd: z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/),
    durationMinutes: z.number().int().positive(),
    hourlyRateMinor: z.number().int().nonnegative(),
    slotPriceMinor: z.number().int().nonnegative(),
    currency: pitchRentalCurrencySchema,
  })
  .strict();

export const pitchPublicAvailabilityDaySchema = z
  .object({
    date: venueDateSchema,
    slots: z.array(pitchPublicAvailableSlotSchema),
  })
  .strict();

export const pitchPublicAvailabilitySchema = z
  .object({
    resourceId: z.string().min(1),
    resourceName: z.string().min(1),
    timeZone: z.string().min(1).nullable(),
    slotDurationMinutes: z.number().int().positive(),
    bookable: z.boolean(),
    unavailableReason: z
      .enum(["MISSING_LOCATION", "MISSING_OPENING_HOURS", "NO_COMPLETE_SLOT", "MISSING_PRICE"])
      .nullable(),
    days: z.array(pitchPublicAvailabilityDaySchema).max(PITCH_PUBLIC_AVAILABILITY_MAX_DAYS),
  })
  .strict();

export type PitchPublicAvailabilityQuery = z.infer<typeof pitchPublicAvailabilityQuerySchema>;
export type PitchPublicAvailableSlot = z.infer<typeof pitchPublicAvailableSlotSchema>;
export type PitchPublicAvailabilityDay = z.infer<typeof pitchPublicAvailabilityDaySchema>;
export type PitchPublicAvailability = z.infer<typeof pitchPublicAvailabilitySchema>;
