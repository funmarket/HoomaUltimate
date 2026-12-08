import { placeVenueLocationPairSchema } from "@hooma/contracts/places";
import { detectDeviceTimezone, isIanaTimezone, regionsForTimeZone } from "../time/device-timezone";

/**
 * The single ISO country whose zones include `zone`, or null when the runtime cannot enumerate,
 * knows no match, or several countries share the zone. It never guesses: the caller then asks.
 * Only codes the Places contract accepts together with the zone are returned.
 */
export function countryForTimeZone(zone: string): string | null {
  if (!isIanaTimezone(zone)) return null;
  const assigned = regionsForTimeZone(zone).filter(
    (countryCode) =>
      placeVenueLocationPairSchema.safeParse({ countryCode, timezone: zone }).success,
  );
  return assigned.length === 1 ? assigned[0]! : null;
}

/**
 * The venue country and zone this device reliably implies, or null. A genuine UTC report or an
 * ambiguous zone has no single country, so nothing is proposed.
 */
export function detectedVenueLocation(): {
  readonly countryCode: string;
  readonly timezone: string;
} | null {
  const detected = detectDeviceTimezone();
  if (detected.kind !== "detected") return null;
  const countryCode = countryForTimeZone(detected.timezone);
  return countryCode ? { countryCode, timezone: detected.timezone } : null;
}
