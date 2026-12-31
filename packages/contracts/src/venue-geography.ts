import { z } from "zod";
import { countryCodeSchema } from "./countries.js";

/** Partial geography remains representable for legacy venues. */
export const venueCitySchema = z.string().trim().min(1).max(100);
export const manualVenueGeography = {
  venueCity: venueCitySchema.nullable().optional(),
  venueCountryCode: countryCodeSchema.nullable().optional(),
};
