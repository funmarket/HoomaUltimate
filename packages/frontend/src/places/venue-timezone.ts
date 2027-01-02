import { placeVenueLocationPairSchema } from "@hooma/contracts/places";
import {
  countryTimeZones,
  isIanaTimeZone,
  resolveCountryTimeZone,
} from "@hooma/contracts/time/iana-time-zone";
import { detectDeviceTimezone } from "../time/device-timezone";

/** Physical geography is authoritative; a compatible device zone is only a suggestion. */
export function detectedVenueLocation(countryCode: string | null | undefined, confirmed?: string) {
  if (!countryCode) return null;
  const detected = detectDeviceTimezone();
  const zones = countryTimeZones(countryCode);
  // When the client cannot enumerate the country's zones, an explicit choice is still usable.
  const timezone =
    resolveCountryTimeZone(
      countryCode,
      confirmed || (detected.kind === "detected" ? detected.timezone : null),
    ) ?? (!zones.length && confirmed && isIanaTimeZone(confirmed) ? confirmed : null);
  if (!timezone) return null;
  return placeVenueLocationPairSchema.safeParse({ countryCode, timezone }).data ?? null;
}
