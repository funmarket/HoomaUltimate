import { z } from "zod";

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

/** Canonical weekly-window cap shared by the schedule API and its editors. */
export const PITCH_SCHEDULE_MAX_WINDOWS = 28;

export const pitchResourceScheduleReplaceSchema = z
  .array(pitchResourceScheduleEntrySchema)
  .max(PITCH_SCHEDULE_MAX_WINDOWS)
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

export type PitchWeekday = z.infer<typeof pitchWeekdaySchema>;

export type PitchResourceScheduleEntry = z.infer<typeof pitchResourceScheduleEntrySchema>;

export type PitchScheduleBlockReason = z.infer<typeof pitchScheduleBlockReasonSchema>;

export type PitchScheduleBlockCreateInput = z.infer<typeof pitchScheduleBlockCreateSchema>;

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
