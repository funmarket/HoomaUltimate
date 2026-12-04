import type { PitchResourceSummary } from "@hooma/contracts/pitch";

export const calendarFields: readonly PitchResourceSummary[] = [
  { id: "field-1", name: "North field" },
  { id: "field-2", name: "Indoor field" },
].map((field, sortOrder) => ({
  ...field,
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: sortOrder ? "INDOOR" : "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  baseRateMinor: 35000,
  currency: "TND",
  sortOrder,
  archivedAt: null,
  createdAt: "2030-06-01T00:00:00.000Z",
  updatedAt: "2030-06-01T00:00:00.000Z",
}));
