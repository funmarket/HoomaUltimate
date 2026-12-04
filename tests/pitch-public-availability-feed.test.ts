import assert from "node:assert/strict";
import test from "node:test";
import { PitchCalendarService } from "../apps/api/src/modules/pitch/application/pitch-calendar.service.js";
import type {
  PitchCalendarRepository,
  PitchCalendarSource,
} from "../apps/api/src/modules/pitch/application/pitch-calendar.repository.js";

const baseSource: PitchCalendarSource = {
  resourceId: "field-1",
  placeId: "place-1",
  resourceName: "Field 1",
  slotDurationMinutes: 60,
  baseRateMinor: 80_000,
  currency: "TND",
  countryCode: "TN",
  resourceArchived: false,
  pitchApproved: true,
  timeZone: "Africa/Tunis",
  schedules: [
    { weekday: "TUESDAY", startMinute: 600, endMinute: 780 },
    { weekday: "WEDNESDAY", startMinute: 600, endMinute: 660 },
  ],
  rateRules: [],
};

function serviceFor(
  source: PitchCalendarSource,
  conflicts: {
    bookings: { startsAt: Date; endsAt: Date }[];
    blocks: { startsAt: Date; endsAt: Date }[];
  },
) {
  const repository: PitchCalendarRepository = {
    readPublicCalendar: async () => ({ source, conflicts }),
    readOwnerCalendar: async () => {
      throw new Error("Public availability must not read private booking details");
    },
  };
  return new PitchCalendarService(repository, () => new Date("2026-11-30T00:00:00.000Z"));
}

test("public availability returns only available slots across days", async () => {
  // Tue 2026-12-01 Tunis (UTC+1): 10:00-13:00 local = 09:00-12:00Z
  const service = serviceFor(baseSource, {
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
  });
  const result = await service.getPublicAvailability("place-1", "field-1", {
    from: "2026-12-01",
    days: "3",
  });
  assert.equal(result.bookable, true);
  assert.deepEqual(
    result.days.map((day) => [day.date, day.slots.map((slot) => slot.localStart)]),
    [
      ["2026-12-01", ["12:00"]],
      ["2026-12-02", ["10:00"]],
      ["2026-12-03", []],
    ],
  );
  const text = JSON.stringify(result);
  for (const leaked of ["OCCUPIED", "BLOCKED", "UNPAID", "CLOSED", "bookingId"]) {
    assert.equal(text.includes(leaked), false, leaked);
  }
});

test("public availability is empty and not bookable until pricing exists", async () => {
  const service = serviceFor(
    { ...baseSource, baseRateMinor: null, currency: null },
    { bookings: [], blocks: [] },
  );
  const result = await service.getPublicAvailability("place-1", "field-1", { from: "2026-12-01" });
  assert.equal(result.bookable, false);
  assert.equal(result.days.length, 7);
  assert.ok(result.days.every((day) => day.slots.length === 0));
});

test("public availability rejects invalid ranges", async () => {
  const service = serviceFor(baseSource, { bookings: [], blocks: [] });
  await assert.rejects(() => service.getPublicAvailability("p", "f", { from: "2026-02-31" }));
  await assert.rejects(() =>
    service.getPublicAvailability("p", "f", { from: "2026-12-01", days: "15" }),
  );
  await assert.rejects(
    () => service.getPublicAvailability("p", "f", { from: "9999-12-29", days: 4 }),
    { code: "INVALID_PITCH_CALENDAR_DATE" },
  );
  const lastDays = await service.getPublicAvailability("p", "f", { from: "9999-12-29", days: 3 });
  assert.deepEqual(
    lastDays.days.map((day) => day.date),
    ["9999-12-29", "9999-12-30", "9999-12-31"],
  );
});

test("feed distinguishes missing hours, short windows and priced but full inventory", async () => {
  for (const [schedules, expected] of [
    [[], "MISSING_OPENING_HOURS"],
    [[{ weekday: "TUESDAY", startMinute: 600, endMinute: 630 }], "NO_COMPLETE_SLOT"],
  ] as const) {
    const result = await serviceFor(
      { ...baseSource, schedules: [...schedules] },
      { bookings: [], blocks: [] },
    ).getPublicAvailability("place-1", "field-1", { from: "2026-12-01" });
    assert.equal(result.unavailableReason, expected);
    assert.equal(result.bookable, false);
  }
  const result = await serviceFor(baseSource, {
    bookings: [{ startsAt: new Date("2026-12-01T00:00Z"), endsAt: new Date("2026-12-08T00:00Z") }],
    blocks: [],
  }).getPublicAvailability("place-1", "field-1", { from: "2026-12-01" });
  assert.equal(result.bookable, true);
  assert.ok(result.days.every((day) => day.slots.length === 0));
});

test("feed retains dense one-minute availability through fourteen days and uses one conflict read", async () => {
  const source: PitchCalendarSource = {
    ...baseSource,
    slotDurationMinutes: 1,
    baseRateMinor: 0,
    schedules: (
      ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const
    ).map((weekday) => ({ weekday, startMinute: 0, endMinute: 1440 })),
  };
  let reads = 0,
    clocks = 0;
  const service = new PitchCalendarService(
    {
      readOwnerCalendar: async () => {
        throw Error("private read");
      },
      readPublicCalendar: async (_placeId, _resourceId, range) => {
        reads++;
        assert.equal(range.startsAt.toISOString(), "2026-11-29T00:00:00.000Z");
        assert.equal(range.endsAt.toISOString(), "2026-12-17T00:00:00.000Z");
        return { source, conflicts: { bookings: [], blocks: [] } };
      },
    },
    () => {
      clocks++;
      return new Date("2026-11-30T00:00Z");
    },
  );
  const start = performance.now();
  const result = await service.getPublicAvailability("place-1", "field-1", {
    from: "2026-12-01",
    days: 14,
  });
  assert.equal(result.days.length, 14);
  assert.ok(result.days.every((d) => d.slots.length === 1440));
  assert.equal(reads, 1);
  assert.equal(clocks, 1);
  const { pitchPublicAvailabilitySchema } = await import("@hooma/contracts/pitch");
  assert.equal(pitchPublicAvailabilitySchema.safeParse(result).success, true);
  console.log(
    `Dense availability: ${result.days.flatMap((d) => d.slots).length} slots, ${Buffer.byteLength(JSON.stringify(result))} bytes, ${Math.round(performance.now() - start)} ms`,
  );
});
