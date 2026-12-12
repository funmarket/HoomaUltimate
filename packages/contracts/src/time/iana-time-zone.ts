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
