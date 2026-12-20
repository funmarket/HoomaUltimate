import { ISO_3166_ALPHA_2_CODES } from "@hooma/contracts";
import type { GeocodedLocation } from "@hooma/contracts/geolocation";

export function countryFromVenueAddress(address: string, language: string): string | null {
  // Use a complete final address component, not a substring or the organiser's location.
  const segments = address.split(/[,،\n]/);
  const suffix = segments.at(-1)?.trim().toLocaleLowerCase(language);
  if (segments.length < 2 || !suffix) return null;
  for (const locale of new Set([language, "en"])) {
    const names = new Intl.DisplayNames(locale, { type: "region", fallback: "none" });
    const matches = ISO_3166_ALPHA_2_CODES.filter(
      (code) => names.of(code)?.toLocaleLowerCase(language) === suffix,
    );
    if (matches.length === 1) return matches[0]!;
  }
  return null;
}

export function countryFromVenueLookup(results: readonly GeocodedLocation[]): string | null {
  const first = results[0]?.external?.address.countryCode;
  return first && results.every((result) => result.external?.address.countryCode === first)
    ? first
    : null;
}
