import assert from "node:assert/strict";
import test from "node:test";
import {
  calculatePitchRentalQuote,
  type PitchRentalQuoteFacts,
} from "../apps/api/src/modules/pitch/application/pitch-rental-quote.policy.js";

const facts: PitchRentalQuoteFacts = {
  place: {
    id: "place-1",
    countryCode: "TN",
    timeZone: "Africa/Tunis",
  },
  resource: {
    id: "resource-1",
    slotDurationMinutes: 30,
    baseRateMinor: 10_000,
    currency: "TND",
  },
  schedules: [{ weekday: "MONDAY", startMinute: 540, endMinute: 720 }],
  rateRules: [{ weekday: "MONDAY", startMinute: 600, endMinute: 660, priceMinor: 15_000 }],
};

test("Pitch quote multiplies the hourly rate across base and peak segments", () => {
  const result = calculatePitchRentalQuote(
    facts,
    { startsAt: "2030-03-04T08:30:00.000Z", durationMinutes: 90 },
    [],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(result.kind, "QUOTED");
  if (result.kind !== "QUOTED") return;
  assert.equal(result.quote.startsAt, "2030-03-04T08:30:00.000Z");
  assert.equal(result.quote.endsAt, "2030-03-04T10:00:00.000Z");
  assert.equal(result.quote.durationMinutes, 90);
  assert.equal(result.quote.amountMinor, 20_000);
  assert.equal(result.quote.currency, "TND");
  assert.equal(result.quote.countryCode, "TN");
});

test("Pitch quote treats rate windows as half-open and rounds once in integer minor units", () => {
  const boundary = calculatePitchRentalQuote(
    facts,
    { startsAt: "2030-03-04T10:00:00.000Z", durationMinutes: 30 },
    [],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(boundary.kind, "QUOTED");
  if (boundary.kind === "QUOTED") assert.equal(boundary.quote.amountMinor, 5_000);

  const halfMinor = calculatePitchRentalQuote(
    {
      ...facts,
      resource: { ...facts.resource, slotDurationMinutes: 30, baseRateMinor: 1 },
      rateRules: [],
    },
    { startsAt: "2030-03-04T08:30:00.000Z", durationMinutes: 30 },
    [],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(halfMinor.kind, "QUOTED");
  if (halfMinor.kind === "QUOTED") assert.equal(halfMinor.quote.amountMinor, 1);
});

test("Pitch quote rejects invalid duration, closed time, missing setup, and real interval conflicts", () => {
  const notAligned = calculatePitchRentalQuote(
    facts,
    { startsAt: "2030-03-04T08:30:00.000Z", durationMinutes: 45 },
    [],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(notAligned.kind, "INVALID_DURATION");

  const offSlotGrid = calculatePitchRentalQuote(
    facts,
    { startsAt: "2030-03-04T09:15:00.000Z", durationMinutes: 30 },
    [],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(offSlotGrid.kind, "INVALID_START_TIME");

  const closed = calculatePitchRentalQuote(
    facts,
    { startsAt: "2030-03-04T11:00:00.000Z", durationMinutes: 30 },
    [],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(closed.kind, "OUTSIDE_SCHEDULE");

  const unconfigured = calculatePitchRentalQuote(
    {
      ...facts,
      place: { id: "place-1", countryCode: null, timeZone: null },
    },
    { startsAt: "2030-03-04T08:30:00.000Z", durationMinutes: 30 },
    [],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(unconfigured.kind, "VENUE_SETUP_REQUIRED");

  const overlap = calculatePitchRentalQuote(
    facts,
    { startsAt: "2030-03-04T08:30:00.000Z", durationMinutes: 30 },
    [
      {
        startsAt: new Date("2030-03-04T08:45:00.000Z"),
        endsAt: new Date("2030-03-04T09:30:00.000Z"),
      },
    ],
    new Date("2030-03-01T00:00:00.000Z"),
  );
  assert.equal(overlap.kind, "SLOT_BLOCKED");
});
