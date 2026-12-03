import assert from "node:assert/strict";
import test from "node:test";
import { PitchCalendarService } from "../apps/api/src/modules/pitch/application/pitch-calendar.service.js";
import type {
  PitchCalendarRepository,
  PitchCalendarSource,
} from "../apps/api/src/modules/pitch/application/pitch-calendar.repository.js";

test("public Pitch month exposes availability only, never booking or payment details", async () => {
  const source: PitchCalendarSource = {
    resourceId: "field-1",
    placeId: "place-1",
    resourceName: "Field 1 · 5v5",
    slotDurationMinutes: 60,
    baseRateMinor: 3500,
    currency: "TND",
    countryCode: "TN",
    resourceArchived: false,
    pitchApproved: true,
    timeZone: "Africa/Tunis",
    schedules: [{ weekday: "TUESDAY", startMinute: 600, endMinute: 780 }],
    rateRules: [{ weekday: "TUESDAY", startMinute: 720, endMinute: 780, priceMinor: 5_000 }],
  };
  const repository: PitchCalendarRepository = {
    findOwnerCalendarSource: async () => source,
    findPublicCalendarSource: async () => source,
    listPublicCalendarConflicts: async () => ({
      bookings: [
        {
          startsAt: new Date("2026-12-01T09:00:00.000Z"),
          endsAt: new Date("2026-12-01T10:00:00.000Z"),
        },
      ],
      blocks: [
        {
          startsAt: new Date("2026-12-01T10:00:00.000Z"),
          endsAt: new Date("2026-12-01T11:00:00.000Z"),
        },
      ],
    }),
    listCalendarEvents: async () => {
      throw new Error("Public projection must not read private booking details");
    },
  };

  const service = new PitchCalendarService(repository, () => new Date("2026-11-30T00:00:00.000Z"));
  const month = await service.getPublicMonth("place-1", "field-1", { month: "2026-12" });
  assert.deepEqual(month.days[0], {
    date: "2026-12-01",
    status: "AVAILABLE",
    availableCount: 1,
  });
  assert.equal(JSON.stringify(month).includes("private-booking-id"), false);
  assert.equal(JSON.stringify(month).includes("UNPAID"), false);
  assert.equal(JSON.stringify(month).includes("PRIVATE_EVENT"), false);
  assert.deepEqual(Object.keys(month.days[0]!).sort(), ["availableCount", "date", "status"]);

  const day = await service.getPublicDay("place-1", "field-1", { date: "2026-12-01" });
  assert.deepEqual(
    day.slots.map((slot) => slot.status),
    ["OCCUPIED", "BLOCKED", "AVAILABLE"],
  );
  const available = day.slots[2];
  assert.deepEqual(
    available?.status === "AVAILABLE"
      ? {
          hourlyRateMinor: available.hourlyRateMinor,
          slotPriceMinor: available.slotPriceMinor,
          currency: available.currency,
          localStart: available.localStart,
          localEnd: available.localEnd,
        }
      : null,
    {
      hourlyRateMinor: 5_000,
      slotPriceMinor: 5_000,
      currency: "TND",
      localStart: "12:00",
      localEnd: "13:00",
    },
  );
  const publicDay = JSON.stringify(day);
  assert.equal(publicDay.includes("private-booking-id"), false);
  assert.equal(publicDay.includes("block-1"), false);
  assert.equal(publicDay.includes("MAINTENANCE"), false);
  assert.equal(publicDay.includes("UNPAID"), false);
});

test("public calendar marks elapsed and unpriced schedule slots unavailable rather than free", async () => {
  const source: PitchCalendarSource = {
    placeId: "place-1",
    resourceId: "field-1",
    resourceName: "Field 1",
    slotDurationMinutes: 60,
    baseRateMinor: null,
    currency: null,
    countryCode: "TN",
    resourceArchived: false,
    pitchApproved: true,
    timeZone: "Africa/Tunis",
    schedules: [{ weekday: "TUESDAY", startMinute: 600, endMinute: 660 }],
    rateRules: [],
  };
  const repository: PitchCalendarRepository = {
    findOwnerCalendarSource: async () => source,
    findPublicCalendarSource: async () => source,
    listPublicCalendarConflicts: async () => ({ bookings: [], blocks: [] }),
    listCalendarEvents: async () => ({ bookings: [], blocks: [] }),
  };
  const day = await new PitchCalendarService(
    repository,
    () => new Date("2026-12-01T00:00:00.000Z"),
  ).getPublicDay("place-1", "field-1", { date: "2026-12-01" });
  assert.deepEqual(
    day.slots.map((slot) => slot.status),
    ["UNAVAILABLE"],
  );
  assert.equal(JSON.stringify(day).includes("slotPriceMinor"), false);
});

test("public selected-day projection marks elapsed slots and fully closed dates explicitly", async () => {
  const source: PitchCalendarSource = {
    placeId: "place-1",
    resourceId: "field-1",
    resourceName: "Field 1",
    slotDurationMinutes: 60,
    baseRateMinor: 10_000,
    currency: "TND",
    countryCode: "TN",
    resourceArchived: false,
    pitchApproved: true,
    timeZone: "Africa/Tunis",
    schedules: [{ weekday: "TUESDAY", startMinute: 600, endMinute: 660 }],
    rateRules: [],
  };
  const repository: PitchCalendarRepository = {
    findOwnerCalendarSource: async () => source,
    findPublicCalendarSource: async () => source,
    listPublicCalendarConflicts: async () => ({ bookings: [], blocks: [] }),
    listCalendarEvents: async () => ({ bookings: [], blocks: [] }),
  };
  const service = new PitchCalendarService(repository, () => new Date("2026-12-01T12:00:00.000Z"));
  const elapsed = await service.getPublicDay("place-1", "field-1", { date: "2026-12-01" });
  assert.deepEqual(
    elapsed.slots.map((slot) => slot.status),
    ["ELAPSED"],
  );
  const closed = await service.getPublicDay("place-1", "field-1", { date: "2026-12-02" });
  assert.deepEqual(closed.slots, [{ status: "CLOSED" }]);
});

test("public day validation rejects impossible dates before reading calendar data", async () => {
  let reads = 0;
  const source: PitchCalendarSource = {
    placeId: "place-1",
    resourceId: "field-1",
    resourceName: "Field 1",
    slotDurationMinutes: 60,
    baseRateMinor: 10_000,
    currency: "TND",
    countryCode: "TN",
    resourceArchived: false,
    pitchApproved: true,
    timeZone: "Africa/Tunis",
    schedules: [],
    rateRules: [],
  };
  const repository: PitchCalendarRepository = {
    findOwnerCalendarSource: async () => source,
    findPublicCalendarSource: async () => {
      reads += 1;
      return source;
    },
    listPublicCalendarConflicts: async () => ({ bookings: [], blocks: [] }),
    listCalendarEvents: async () => ({ bookings: [], blocks: [] }),
  };
  await assert.rejects(
    new PitchCalendarService(repository).getPublicDay("place-1", "field-1", {
      date: "2026-02-30",
    }),
  );
  assert.equal(reads, 0);
});
