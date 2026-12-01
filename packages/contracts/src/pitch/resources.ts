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
