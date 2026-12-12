import { z } from "zod";
import { athletesSportSchema } from "./athletes.js";

export const arenaEnrollmentUpdateSchema = z.object({
  privateConsent: z.literal(true),
  nickname: z.string().trim().max(100).nullable().optional(),
  sports: z
    .array(athletesSportSchema)
    .min(1)
    .max(9)
    .refine((sports) => new Set(sports).size === sports.length, "Choose each sport only once"),
});

export const arenaEnrollmentSchema = z.object({
  enrolled: z.boolean(),
  nickname: z.string().max(100).nullable(),
  sports: z.array(athletesSportSchema).max(9),
  updatedAt: z.string().datetime().nullable(),
});

export type ArenaEnrollmentUpdate = z.infer<typeof arenaEnrollmentUpdateSchema>;
export type ArenaEnrollment = z.infer<typeof arenaEnrollmentSchema>;
