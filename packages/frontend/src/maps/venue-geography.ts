import { countryCodeSchema } from "@hooma/contracts/countries";
import type { GeographicLocationCandidate } from "@hooma/contracts/geolocation";

export function readVenueGeography(data: FormData) {
  const venueCity = String(data.get("venueCity") ?? "").trim();
  const venueCountryCode = countryCodeSchema.safeParse(data.get("venueCountryCode")).data;
  return { ...(venueCity && { venueCity }), ...(venueCountryCode && { venueCountryCode }) };
}

/** One projection of the confirmed geocoder or approved Place geography; absent facts stay empty. */
export function geographyFromCandidate(candidate: GeographicLocationCandidate | null | undefined) {
  if (!candidate) return { city: "", countryCode: "", houma: "" };
  if ("canonicalPlace" in candidate) {
    return {
      city: candidate.canonicalPlace.city ?? "",
      countryCode: candidate.canonicalPlace.countryCode ?? "",
      houma: candidate.canonicalPlace.houma ?? "",
    };
  }
  const address = candidate.external?.address;
  return {
    city: address?.locality ?? "",
    countryCode: address?.countryCode ?? "",
    houma: address?.neighborhood ?? "",
  };
}
