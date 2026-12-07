import { z } from "zod";

/**
 * Pitch-owned setup checklist vocabulary. Each item names one independent owner
 * setup concern; the list is guidance for owners and never gates by itself.
 * `SCHEDULE` (weekly opening hours) is informational: it must not block phone
 * reservations or owner blocks.
 */
export const pitchSetupItemSchema = z.enum([
  "COUNTRY",
  "TIMEZONE",
  "BASE_RATE",
  "CURRENCY",
  "SCHEDULE",
]);

/** Optional so payloads and fixtures from before this field existed stay valid. */
export const pitchSetupMissingSchema = z.array(pitchSetupItemSchema).max(5).optional();

export type PitchSetupItem = z.infer<typeof pitchSetupItemSchema>;

export interface PitchSetupSnapshot {
  readonly countryCode: string | null;
  readonly timeZone: string | null;
  readonly baseRateMinor: number | null;
  readonly currency: string | null;
  readonly scheduleWindowCount: number;
}

export function pitchSetupMissing(snapshot: PitchSetupSnapshot): PitchSetupItem[] {
  const missing: PitchSetupItem[] = [];
  if (!snapshot.countryCode) missing.push("COUNTRY");
  if (!snapshot.timeZone) missing.push("TIMEZONE");
  if (snapshot.baseRateMinor === null) missing.push("BASE_RATE");
  if (!snapshot.currency) missing.push("CURRENCY");
  if (snapshot.scheduleWindowCount === 0) missing.push("SCHEDULE");
  return missing;
}
