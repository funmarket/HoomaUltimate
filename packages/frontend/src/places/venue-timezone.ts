import { placeVenueLocationPairSchema } from "@hooma/contracts/places";
import { detectDeviceTimezone, regionsForTimeZone } from "../time/device-timezone";

/** Confirmed geography belongs to Places. The device supplies only a compatible time zone. */
export function detectedVenueLocation(countryCode: string | null | undefined) {
  const detected = detectDeviceTimezone();
  if (!countryCode || detected.kind !== "detected") return null;
  if (!regionsForTimeZone(detected.timezone).includes(countryCode)) return null;
  return (
    placeVenueLocationPairSchema.safeParse({ countryCode, timezone: detected.timezone }).data ??
    null
  );
}
