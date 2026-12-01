import { Prisma } from "@prisma/client";

export const pitchRentalQuoteFactsSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  id: true,
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  schedules: {
    select: { weekday: true, startMinute: true, endMinute: true },
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
  },
  rateRules: {
    select: { weekday: true, startMinute: true, endMinute: true, priceMinor: true },
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
  },
  pitchCapability: {
    select: { place: { select: { id: true, countryCode: true, timezone: true } } },
  },
});

export type PitchRentalQuoteFactsRow = Prisma.PitchResourceGetPayload<{
  select: typeof pitchRentalQuoteFactsSelect;
}>;
