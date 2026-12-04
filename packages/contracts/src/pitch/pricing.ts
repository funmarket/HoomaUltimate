import { z } from "zod";
import { cashCurrencySchema } from "../money.js";
import type { PitchRentalCurrency } from "./profile.js";
import { pitchNewSlotDurationSchema } from "./resources.js";
import { pitchWeekdaySchema } from "./schedules.js";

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

export const pitchResourcePricingUpdateSchema = z
  .object({
    baseRateMinor: z.number().int().min(0).max(100_000_000).nullable(),
    currency: cashCurrencySchema.nullable(),
    rules: pitchRateRuleSetSchema,
    slotDurationMinutes: pitchNewSlotDurationSchema.optional(),
    expectedRevision: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .optional(),
  })
  .strict()
  .refine(
    (pricing) =>
      (pricing.baseRateMinor === null && pricing.currency === null && pricing.rules.length === 0) ||
      (pricing.baseRateMinor !== null && pricing.currency !== null),
    "A base hourly rate and currency must be set or cleared together; rules require a base rate",
  )
  .refine(
    ({ slotDurationMinutes, expectedRevision }) =>
      slotDurationMinutes === undefined || expectedRevision !== undefined,
    {
      path: ["expectedRevision"],
      message: "Reload field rates before changing duration and rates together",
    },
  );

export type PitchRateRule = z.infer<typeof pitchRateRuleSchema>;

export type PitchResourcePricingUpdateInput = z.infer<typeof pitchResourcePricingUpdateSchema>;

export type PitchResourcePricingSummary = {
  readonly baseRateMinor: number | null;
  readonly currency: PitchRentalCurrency | null;
  readonly slotDurationMinutes: number;
  readonly revision: string;
  readonly rules: readonly (PitchRateRule & { readonly id: string })[];
};
