import { placeVenueLocationUpdateSchema } from "@hooma/contracts/places";

/**
 * Shared, domain-neutral device time zone utilities for every HOOMA frontend domain.
 *
 * The device zone is only ever a detected suggestion. A stored zone (for example Place.timezone)
 * stays authoritative and is never replaced from here.
 */

export function isIanaTimezone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(new Date());
    return true;
  } catch {
    return false;
  }
}

/** The device zone, or "UTC" when the runtime reports none. Use detectDeviceTimezone to tell them apart. */
export function deviceTimezone(): string {
  const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return resolved && isIanaTimezone(resolved) ? resolved : "UTC";
}

export type DetectedDeviceTimezone =
  { readonly kind: "detected"; readonly timezone: string } | { readonly kind: "unavailable" };

/**
 * A genuine device zone, or "unavailable". Unlike deviceTimezone it never substitutes UTC for a
 * missing or invalid value, so a real "UTC" report stays distinguishable from a fallback.
 */
export function detectDeviceTimezone(): DetectedDeviceTimezone {
  try {
    const resolved = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (resolved && isIanaTimezone(resolved)) return { kind: "detected", timezone: resolved };
  } catch {
    // Treated as unavailable below.
  }
  return { kind: "unavailable" };
}

type LocaleWithZones = Intl.Locale & {
  getTimeZones?: () => string[] | undefined;
  timeZones?: string[];
};

function canonicalZone(zone: string): string {
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone;
  } catch {
    return zone;
  }
}

/**
 * Candidate ISO region codes whose locale data lists `zone` (or its canonical form, so aliases such
 * as Asia/Calcutta match Asia/Kolkata). Empty when the runtime cannot enumerate zones by region.
 */
export function regionsForTimeZone(zone: string): readonly string[] {
  const wanted = new Set([zone, canonicalZone(zone)]);
  const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  const matches: string[] = [];
  for (const first of letters) {
    for (const second of letters) {
      const region = `${first}${second}`;
      try {
        const locale = new Intl.Locale(`und-${region}`) as LocaleWithZones;
        const zones = locale.getTimeZones?.() ?? locale.timeZones;
        if (zones?.some((candidate) => wanted.has(candidate))) matches.push(region);
      } catch {
        // Not a region this runtime knows.
      }
    }
  }
  return matches;
}

/** IANA zones this runtime knows, for validated pickers. Empty when the runtime cannot enumerate. */
export function supportedTimeZones(): readonly string[] {
  const intl = Intl as unknown as { supportedValuesOf?: (key: string) => string[] };
  try {
    return intl.supportedValuesOf?.("timeZone") ?? [];
  } catch {
    return [];
  }
}

/**
 * The single ISO country whose zones include `zone`, or null when the runtime cannot enumerate,
 * knows no match, or several countries share the zone. It never guesses: the caller then asks.
 * Only codes the Places contract accepts together with the zone are returned.
 */
export function countryForTimeZone(zone: string): string | null {
  if (!isIanaTimezone(zone)) return null;
  const assigned = regionsForTimeZone(zone).filter(
    (countryCode) =>
      placeVenueLocationUpdateSchema.safeParse({ countryCode, timezone: zone }).success,
  );
  return assigned.length === 1 ? assigned[0]! : null;
}
