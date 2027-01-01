import { z } from "zod";

/** Normalize a supplied callback or public business number; never invent a country. */
export const contactPhoneSchema = z
  .string()
  .trim()
  .max(40)
  .transform((value) => value.replace(/[ .()-]/g, ""))
  .pipe(z.string().regex(/^\+?\d{7,15}$/));
