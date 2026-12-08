import { placeVenueLocationUpdateSchema } from "@hooma/contracts/places";
import { deviceTimezone } from "../athletes/athletes-calendar-time";

/** IANA zones this runtime knows, for validated pickers. Empty when the runtime cannot enumerate. */
export function supportedTimeZones(): readonly string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    return intl.supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
}

const PLACEHOLDER_ZONE = /^(Etc\/)?(UTC|GMT)$/i;

/**
 * The device's own zone, reusing the shared device-timezone resolver. A placeholder such as UTC means
 * the device is unconfigured and is never a venue's time zone, so it yields null.
 */
export function detectedDeviceTimeZone(): string | null {
  const zone = deviceTimezone();
  return PLACEHOLDER_ZONE.test(zone) ? null : zone;
}

type LocaleWithZones = Intl.Locale & {
  getTimeZones?: () => string[] | undefined;
  timeZones?: string[];
};

/**
 * The single ISO country whose IANA zones include `zone`, from the runtime's own locale data, or null
 * when the runtime cannot tell or several countries share it (the owner then confirms the country).
 */
export function countryForTimeZone(zone: string): string | null {
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const matches: string[] = [];
  for (const first of letters) {
    for (const second of letters) {
      const region = `${first}${second}`;
      try {
        const locale = new Intl.Locale(`und-${region}`) as LocaleWithZones;
        const zones = locale.getTimeZones?.() ?? locale.timeZones;
        if (zones?.includes(zone)) matches.push(region);
      } catch {
        // Not a region this runtime knows.
      }
    }
  }
  // Keep only assigned ISO codes (the Places contract is the authority); retired codes drop out.
  const assigned = matches.filter(
    (countryCode) =>
      placeVenueLocationUpdateSchema.safeParse({ countryCode, timezone: zone }).success,
  );
  return assigned.length === 1 ? assigned[0]! : null;
}
