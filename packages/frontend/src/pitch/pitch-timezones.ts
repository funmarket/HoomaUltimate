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
 * The owner's device zone. It is only ever offered as an editable suggestion: Place.timezone,
 * saved through the Places-owned route, stays the authority for every booking calculation.
 */
export function deviceTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}
