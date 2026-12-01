import type { PitchRateRule, PitchWeekday } from "@hooma/contracts/pitch";

export function resolvePitchRate(input: {
  readonly baseRateMinor: number | null;
  readonly rules: readonly PitchRateRule[];
  readonly weekday: PitchWeekday;
  readonly localMinute: number;
}): number | null {
  if (!Number.isInteger(input.localMinute) || input.localMinute < 0 || input.localMinute >= 1440) {
    throw new RangeError("Pitch rate local minute must be in [0, 1440)");
  }
  const matching = input.rules.filter(
    (rule) =>
      rule.weekday === input.weekday &&
      input.localMinute >= rule.startMinute &&
      input.localMinute < rule.endMinute,
  );
  if (matching.length > 1) throw new Error("Pitch rate rules overlap at the requested minute");
  return matching[0]?.priceMinor ?? input.baseRateMinor;
}
