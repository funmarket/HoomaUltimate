import { z } from "zod";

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

export type PitchAvailabilityWatchCreateInput = z.infer<typeof pitchAvailabilityWatchCreateSchema>;

export type PitchAvailabilityWatchSummary = z.infer<typeof pitchAvailabilityWatchSummarySchema>;
