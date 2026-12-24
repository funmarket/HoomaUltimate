import { z } from "zod";
import { pitchRentalCurrencySchema } from "./profile.js";
import { pitchSetupMissingSchema } from "./setup.js";

export const pitchOwnerCalendarMonthQuerySchema = z
  .object({ month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/) })
  .strict();

export const pitchPublicCalendarDaySchema = z
  .object({
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    status: z.enum(["AVAILABLE", "FULL", "UNAVAILABLE", "CLOSED"]),
    availableCount: z.number().int().nonnegative(),
  })
  .strict();

export const pitchPublicCalendarMonthSchema = z
  .object({
    resourceId: z.string().min(1),
    resourceName: z.string().min(1),
    month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/),
    timeZone: z.string().min(1).nullable(),
    days: z.array(pitchPublicCalendarDaySchema).max(31),
  })
  .strict();

export const pitchPublicCalendarTimedSlotSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("AVAILABLE"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      localStart: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
      localEnd: z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/),
      durationMinutes: z.number().int().positive(),
      hourlyRateMinor: z.number().int().nonnegative(),
      slotPriceMinor: z.number().int().nonnegative(),
      currency: pitchRentalCurrencySchema,
    })
    .strict(),
  z
    .object({
      status: z.literal("OCCUPIED"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      localStart: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
      localEnd: z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/),
      durationMinutes: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      status: z.literal("BLOCKED"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      localStart: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
      localEnd: z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/),
      durationMinutes: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      status: z.literal("ELAPSED"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      localStart: z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/),
      localEnd: z.string().regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/),
      durationMinutes: z.number().int().positive(),
    })
    .strict(),
  z
    .object({
      status: z.literal("UNAVAILABLE"),
      startsAt: z.string().datetime({ offset: true }).optional(),
      endsAt: z.string().datetime({ offset: true }).optional(),
      localStart: z
        .string()
        .regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
        .optional(),
      localEnd: z
        .string()
        .regex(/^(?:(?:[01]\d|2[0-3]):[0-5]\d|24:00)$/)
        .optional(),
      durationMinutes: z.number().int().positive().optional(),
    })
    .strict(),
  z.object({ status: z.literal("CLOSED") }).strict(),
]);

export const pitchPublicCalendarScheduleSchema = z
  .object({
    resourceId: z.string().min(1),
    resourceName: z.string().min(1),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    timeZone: z.string().min(1).nullable(),
    slots: z.array(pitchPublicCalendarTimedSlotSchema).max(1500),
  })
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
    setupMissing: pitchSetupMissingSchema,
    days: z.array(pitchOwnerCalendarDaySummarySchema).max(31),
  })
  .strict();

export const pitchOwnerCalendarSlotSchema = z.discriminatedUnion("status", [
  z
    .object({
      status: z.literal("AVAILABLE"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
      hourlyRateMinor: z.number().int().nonnegative(),
      slotPriceMinor: z.number().int().nonnegative(),
      currency: pitchRentalCurrencySchema,
    })
    .strict(),
  z
    .object({
      status: z.literal("ELAPSED"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      status: z.literal("UNAVAILABLE"),
      startsAt: z.string().datetime({ offset: true }),
      endsAt: z.string().datetime({ offset: true }),
    })
    .strict(),
  z
    .object({
      status: z.literal("RESERVED"),
      /** True until the venue owner confirms the reservation. */
      awaitingConfirmation: z.boolean(),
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
      awaitingConfirmation: z.boolean(),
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
    setupMissing: pitchSetupMissingSchema,
    slots: z.array(pitchOwnerCalendarSlotSchema).max(1500),
  })
  .strict();

export type PitchOwnerCalendarMonth = z.infer<typeof pitchOwnerCalendarMonthSchema>;

export type PitchPublicCalendarMonth = z.infer<typeof pitchPublicCalendarMonthSchema>;

export type PitchPublicCalendarDay = z.infer<typeof pitchPublicCalendarDaySchema>;

export type PitchPublicCalendarSchedule = z.infer<typeof pitchPublicCalendarScheduleSchema>;

export type PitchPublicCalendarTimedSlot = z.infer<typeof pitchPublicCalendarTimedSlotSchema>;

export type PitchOwnerCalendarDay = z.infer<typeof pitchOwnerCalendarDaySchema>;

export type PitchOwnerCalendarDaySummary = z.infer<typeof pitchOwnerCalendarDaySummarySchema>;

export type PitchOwnerCalendarSlot = z.infer<typeof pitchOwnerCalendarSlotSchema>;
