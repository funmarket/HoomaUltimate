import assert from "node:assert/strict";
import test from "node:test";
import {
  pitchAvailabilitySearchQuerySchema,
  pitchAvailabilitySearchResultSchema,
} from "@hooma/contracts/pitch";
import type {
  PitchSearchCandidate,
  PitchSearchSnapshot,
} from "../apps/api/src/modules/pitch/application/pitch-search.repository.js";
import { PitchSearchService } from "../apps/api/src/modules/pitch/application/pitch-search.service.js";

const candidate: PitchSearchCandidate = {
  resourceId: "resource-1",
  resourceName: "Main field",
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: true,
  slotDurationMinutes: 60,
  baseRateMinor: 10_000,
  currency: "TND",
  countryCode: "TN",
  timeZone: "Africa/Tunis",
  place: {
    id: "place-1",
    slug: "club",
    name: "Club",
    address: "1 Field Road",
    city: "Tunis",
    houma: "Centre",
    latitude: 36.8,
    longitude: 10.18,
    submissionOrigin: "OWNER",
    directorySource: "OWNER",
    hasActiveVerifiedOwnership: false,
  },
};

function repository(overrides: Partial<PitchSearchSnapshot> = {}) {
  const calls = { candidates: 0, schedules: 0, blocks: 0, bookings: 0, rates: 0 };
  const snapshot: PitchSearchSnapshot = {
    async listCandidates() {
      calls.candidates += 1;
      return { items: [candidate], hasMore: false };
    },
    async listSchedules(resourceIds, weekday) {
      calls.schedules += 1;
      assert.deepEqual(resourceIds, [candidate.resourceId]);
      assert.equal(weekday, "MONDAY");
      return [{ resourceId: candidate.resourceId, weekday, startMinute: 540, endMinute: 720 }];
    },
    async listActiveBlocks(resourceIds) {
      calls.blocks += 1;
      assert.deepEqual(resourceIds, [candidate.resourceId]);
      return [
        {
          resourceId: candidate.resourceId,
          startsAt: new Date("2030-03-04T10:00:00Z"),
          endsAt: new Date("2030-03-04T11:00:00Z"),
        },
      ];
    },
    async listActiveBookings(resourceIds) {
      calls.bookings += 1;
      assert.deepEqual(resourceIds, [candidate.resourceId]);
      return [];
    },
    async listRateRules(resourceIds) {
      calls.rates += 1;
      assert.deepEqual(resourceIds, [candidate.resourceId]);
      return [
        {
          resourceId: candidate.resourceId,
          weekday: "MONDAY",
          startMinute: 600,
          endMinute: 660,
          priceMinor: 15_000,
        },
      ];
    },
    ...overrides,
  };
  const value = {
    withReadSnapshot: <T>(read: (repo: PitchSearchSnapshot) => Promise<T>) => read(snapshot),
  };
  return { value, calls };
}

test("availability search validates bounded complete filters and real dates", () => {
  const base = { date: "2030-03-04" };
  assert.equal(pitchAvailabilitySearchQuerySchema.safeParse(base).success, true);
  assert.equal(
    pitchAvailabilitySearchQuerySchema.safeParse({ ...base, resourceId: "field-one" }).success,
    true,
    "selected-resource lookups are available without expanding the search page size",
  );
  assert.equal(
    pitchAvailabilitySearchQuerySchema.safeParse({
      ...base,
      resourceId: "field-one",
      cursor: "resource-next",
    }).success,
    false,
  );
  assert.equal(
    pitchAvailabilitySearchQuerySchema.safeParse({ ...base, lat: "36.8" }).success,
    false,
    "coordinates and radius are an all-or-nothing filter",
  );
  assert.equal(
    pitchAvailabilitySearchQuerySchema.safeParse({
      ...base,
      lat: "36.8",
      lng: "10.18",
      radiusKm: "25",
      limit: "101",
    }).success,
    false,
  );
  assert.equal(
    pitchAvailabilitySearchQuerySchema.safeParse({ ...base, date: "2030-02-30" }).success,
    false,
  );
  assert.equal(
    pitchAvailabilitySearchQuerySchema.safeParse({ ...base, fromTime: "09:00" }).success,
    false,
  );
});

test("availability uses batch reads, venue-local slots, peak rates, and excludes owner blocks", async () => {
  const { value, calls } = repository();
  const service = new PitchSearchService(value);
  const result = await service.search(
    pitchAvailabilitySearchQuerySchema.parse({
      date: "2030-03-04",
      fromTime: "09:00",
      toTime: "12:00",
      lat: "36.8",
      lng: "10.18",
      radiusKm: "5",
    }),
  );
  assert.deepEqual(
    result.items.map(({ localStart, hourlyRateMinor }) => [localStart, hourlyRateMinor]),
    [
      ["09:00", 10_000],
      ["10:00", 15_000],
    ],
  );
  assert.deepEqual(calls, { candidates: 1, schedules: 1, blocks: 1, bookings: 1, rates: 1 });
  assert.equal(pitchAvailabilitySearchResultSchema.safeParse(result).success, true);
});

test("availability response contract rejects private booking or payment fields", () => {
  const { value } = repository();
  const service = new PitchSearchService(value);
  return service
    .search(pitchAvailabilitySearchQuerySchema.parse({ date: "2030-03-04" }))
    .then((result) => {
      const first = result.items[0]!;
      assert.equal(
        pitchAvailabilitySearchResultSchema.safeParse({
          ...result,
          items: [{ ...first, bookedByUserId: "private-user", paymentStatus: "PAID" }],
        }).success,
        false,
      );
    });
});

test("availability search excludes slots occupied by active Pitch bookings", async () => {
  const { value } = repository({
    async listActiveBlocks() {
      return [];
    },
    async listActiveBookings() {
      return [
        {
          resourceId: candidate.resourceId,
          startsAt: new Date("2030-03-04T08:00:00Z"),
          endsAt: new Date("2030-03-04T09:00:00Z"),
        },
      ];
    },
  });
  const result = await new PitchSearchService(value).search(
    pitchAvailabilitySearchQuerySchema.parse({
      date: "2030-03-04",
      fromTime: "09:00",
      toTime: "12:00",
    }),
  );
  assert.deepEqual(
    result.items.map(({ localStart }) => localStart),
    ["10:00", "11:00"],
  );
});

test("availability search excludes elapsed slots using the same start-time rule as quotes", async () => {
  const { value } = repository({
    async listActiveBlocks() {
      return [];
    },
  });
  const result = await new PitchSearchService(
    value,
    () => new Date("2030-03-04T09:30:00.000Z"),
  ).search(
    pitchAvailabilitySearchQuerySchema.parse({
      date: "2030-03-04",
      fromTime: "09:00",
      toTime: "12:00",
    }),
  );
  assert.deepEqual(
    result.items.map(({ localStart }) => localStart),
    ["11:00"],
  );
});
