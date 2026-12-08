import { detectDeviceTimezone } from "../time/device-timezone";

export { supportedTimeZones } from "../time/device-timezone";
export { countryForTimeZone } from "../places/venue-timezone";

/**
 * The device's genuine zone as an editable suggestion, or null when the runtime reports none.
 * A real "UTC" report is a genuine zone: it can be suggested, but it has no single country, so it
 * is never saved automatically.
 */
export function detectedDeviceTimeZone(): string | null {
  const detected = detectDeviceTimezone();
  return detected.kind === "detected" ? detected.timezone : null;
}
