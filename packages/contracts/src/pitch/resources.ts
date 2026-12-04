import { z } from "zod";
import { footballFormatSchema, type FootballFormatInput } from "../football-format.js";
import type { PitchRentalCurrency } from "./profile.js";

export const pitchResourceSurfaceTypeSchema = z.enum([
  "ARTIFICIAL_TURF",
  "NATURAL_GRASS",
  "HARD_SURFACE",
  "OTHER",
]);

export const pitchResourceEnvironmentSchema = z.enum(["OUTDOOR", "INDOOR", "COVERED"]);

export const PITCH_MIN_SLOT_DURATION_MINUTES = 60;
export const PITCH_MAX_SLOT_DURATION_MINUTES = 1440;
export const PITCH_SLOT_DURATION_STEP_MINUTES = 30;
export const PITCH_SLOT_DURATION_MESSAGE = "Choose 60 to 1440 minutes in 30-minute increments.";

export const pitchNewSlotDurationSchema = z
  .number()
  .int(PITCH_SLOT_DURATION_MESSAGE)
  .min(PITCH_MIN_SLOT_DURATION_MINUTES, PITCH_SLOT_DURATION_MESSAGE)
  .max(PITCH_MAX_SLOT_DURATION_MINUTES, PITCH_SLOT_DURATION_MESSAGE)
  .multipleOf(PITCH_SLOT_DURATION_STEP_MINUTES, PITCH_SLOT_DURATION_MESSAGE);

export const pitchResourceCreateSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    format: footballFormatSchema,
    surfaceType: pitchResourceSurfaceTypeSchema,
    environment: pitchResourceEnvironmentSchema,
    floodlit: z.boolean().default(false),
    slotDurationMinutes: pitchNewSlotDurationSchema.default(PITCH_MIN_SLOT_DURATION_MINUTES),
  })
  .strict();

export const pitchResourceUpdateSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    format: footballFormatSchema.optional(),
    surfaceType: pitchResourceSurfaceTypeSchema.optional(),
    environment: pitchResourceEnvironmentSchema.optional(),
    floodlit: z.boolean().optional(),
    // An old client may send an unchanged legacy duration alongside a metadata edit.
    // The resource transaction compares it with the locked row before validating a change.
    slotDurationMinutes: z.number().int().min(1).max(PITCH_MAX_SLOT_DURATION_MINUTES).optional(),
    sortOrder: z.number().int().min(0).max(100_000).optional(),
  })
  .strict()
  .refine(
    (input) => Object.keys(input).length > 0,
    "At least one Pitch resource field is required",
  );

export type PitchResourceSurfaceType = z.infer<typeof pitchResourceSurfaceTypeSchema>;

export type PitchResourceEnvironment = z.infer<typeof pitchResourceEnvironmentSchema>;

export type PitchResourceCreateInput = z.infer<typeof pitchResourceCreateSchema>;

export type PitchResourceUpdateInput = z.infer<typeof pitchResourceUpdateSchema>;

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
