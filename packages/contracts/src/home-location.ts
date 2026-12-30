import { z } from "zod";
import { countryCodeSchema } from "./countries.js";

/** A private, user-declared locality. Null clears the pair; omission preserves it. */
export const homeLocationSchema = z.object({
  countryCode: countryCodeSchema,
  city: z
    .string()
    .trim()
    .transform((city) => city.normalize("NFC").replace(/\s+/gu, " "))
    .pipe(
      z
        .string()
        .min(1)
        .max(100)
        .regex(/^[^\p{Cc}]+$/u),
    ),
});
export type HomeLocation = z.infer<typeof homeLocationSchema>;

export const telegramAccountSetupSchema = z.object({
  homeLocation: homeLocationSchema.nullable().optional(),
});
