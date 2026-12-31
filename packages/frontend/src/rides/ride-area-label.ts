import type { GeographicLocationCandidate } from "@hooma/contracts/geolocation";
import { geographyFromCandidate } from "../maps/venue-geography";

/** Public ride area from the chosen point. Never use the private address or coordinates. */
export function rideAreaFromCandidate(
  candidate: GeographicLocationCandidate | null | undefined,
  language: string,
): string {
  const { city, countryCode } = geographyFromCandidate(candidate);
  if (!city) return "";
  const country = countryCode
    ? new Intl.DisplayNames([language], { type: "region" }).of(countryCode)
    : undefined;
  // The existing Ride area contract caps labels at 160 characters.
  return country
    ? `${city.slice(0, Math.max(1, 158 - country.length))}, ${country}`
    : city.slice(0, 160);
}
