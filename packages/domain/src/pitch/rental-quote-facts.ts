import { isCashCurrency } from "@hooma/contracts/money";
import type { PitchRateRule, PitchResourceScheduleEntry } from "@hooma/contracts/pitch";
import type { PitchRentalQuoteFacts } from "./rental-quote.policy.js";

export type PitchRentalQuoteFactsProjection = {
  readonly id: string;
  readonly slotDurationMinutes: number;
  readonly baseRateMinor: number | null;
  readonly currency: string | null;
  readonly schedules: readonly PitchResourceScheduleEntry[];
  readonly rateRules: readonly PitchRateRule[];
  readonly pitchCapability: {
    readonly place: {
      readonly id: string;
      readonly countryCode: string | null;
      readonly timezone: string | null;
    };
  };
};

export function pitchRentalQuoteFactsFromProjection(
  row: PitchRentalQuoteFactsProjection,
): PitchRentalQuoteFacts {
  return {
    place: {
      id: row.pitchCapability.place.id,
      countryCode: row.pitchCapability.place.countryCode,
      timeZone: row.pitchCapability.place.timezone,
    },
    resource: {
      id: row.id,
      slotDurationMinutes: row.slotDurationMinutes,
      baseRateMinor: row.baseRateMinor,
      currency: isCashCurrency(row.currency) ? row.currency : null,
    },
    schedules: row.schedules,
    rateRules: row.rateRules,
  };
}
