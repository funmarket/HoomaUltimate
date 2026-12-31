import { countryCodeSchema } from "@hooma/contracts/countries";

export function readVenueGeography(data: FormData) {
  const venueCity = String(data.get("venueCity") ?? "").trim();
  const venueCountryCode = countryCodeSchema.safeParse(data.get("venueCountryCode")).data;
  return { ...(venueCity && { venueCity }), ...(venueCountryCode && { venueCountryCode }) };
}
