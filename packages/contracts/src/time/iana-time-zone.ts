/**
 * The single IANA time-zone validator for every HOOMA contract and client.
 *
 * Only named IANA zones are accepted (for example "Africa/Tunis" or "UTC"); the runtime's
 * numeric-offset forms are rejected so a stored zone stays a stable, region-based identifier.
 */
const IANA_TIME_ZONE_SHAPE = /^[A-Za-z][A-Za-z0-9_+.-]*(?:\/[A-Za-z0-9_+.-]+)*$/;

export function isIanaTimeZone(value: string): boolean {
  if (!IANA_TIME_ZONE_SHAPE.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value }).format(0);
    return true;
  } catch {
    return false;
  }
}

/** ICU's territory catalogue, shared by Places clients and the server. */
export function countryTimeZones(countryCode: string): readonly string[] {
  if (!/^[A-Z]{2}$/.test(countryCode)) return [];
  try {
    const locale = new Intl.Locale(`und-${countryCode}`) as Intl.Locale & {
      getTimeZones?: () => string[] | undefined;
      timeZones?: string[];
    };
    return [...new Set(locale.getTimeZones?.() ?? locale.timeZones ?? [])].filter(isIanaTimeZone);
  } catch {
    return [];
  }
}

function canonicalTimeZone(zone: string): string {
  return new Intl.DateTimeFormat("en-US", { timeZone: zone }).resolvedOptions().timeZone;
}

/** A single-zone territory needs no device input; multiple zones require a compatible choice. */
export function resolveCountryTimeZone(countryCode: string, chosen?: string | null): string | null {
  const zones = countryTimeZones(countryCode);
  if (zones.length === 1) return zones[0]!;
  if (!chosen || !isIanaTimeZone(chosen)) return null;
  const canonical = canonicalTimeZone(chosen);
  return zones.find((zone) => canonicalTimeZone(zone) === canonical) ?? null;
}
