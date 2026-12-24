import assert from "node:assert/strict";
import test from "node:test";
import type { PitchCalendarRepository } from "../apps/api/src/modules/pitch/application/pitch-calendar.repository.js";
import { PitchCalendarService } from "../apps/api/src/modules/pitch/application/pitch-calendar.service.js";

function repository(overrides: Partial<PitchCalendarRepository> = {}): PitchCalendarRepository {
  return {
    findPublicCalendarSource: async () => ({
      resourceId: "field-1",
      placeId: "place-1",
      resourceName: "North field",
      slotDurationMinutes: 60,
      baseRateMinor: 12_000,
      currency: "TND",
      countryCode: "TN",
      resourceArchived: false,
      pitchApproved: true,
      timeZone: "America/New_York",
      schedules: [{ weekday: "SUNDAY", startMinute: 0, endMinute: 240 }],
      rateRules: [{ weekday: "SUNDAY", startMinute: 180, endMinute: 240, priceMinor: 18_000 }],
    }),
    listPublicCalendarConflicts: async () => ({ bookings: [], blocks: [] }),
    findOwnerCalendarSource: async () => ({
      resourceId: "field-1",
      placeId: "place-1",
      resourceName: "North field",
      slotDurationMinutes: 60,
      baseRateMinor: 12_000,
      currency: "TND",
      countryCode: "TN",
      resourceArchived: false,
      pitchApproved: true,
      timeZone: "America/New_York",
      schedules: [{ weekday: "SUNDAY", startMinute: 0, endMinute: 240 }],
      rateRules: [{ weekday: "SUNDAY", startMinute: 180, endMinute: 240, priceMinor: 18_000 }],
    }),
    listCalendarEvents: async () => ({
      bookings: [
        {
          id: "booking-paid-unknown",
          status: "ACTIVE",
          startsAt: new Date("2026-03-08T05:00:00.000Z"),
          endsAt: new Date("2026-03-08T06:00:00.000Z"),
          quotedPriceMinor: 12_000,
          quotedCurrency: "TND",
          paymentStatus: "UNPAID",
        },
        {
          id: "booking-free",
          status: "ACTIVE",
          startsAt: new Date("2026-03-15T05:00:00.000Z"),
          endsAt: new Date("2026-03-15T06:00:00.000Z"),
          quotedPriceMinor: 0,
          quotedCurrency: "TND",
          paymentStatus: "NOT_REQUIRED",
        },
      ],
      blocks: [
        {
          id: "block-1",
          startsAt: new Date("2026-03-16T14:00:00.000Z"),
          endsAt: new Date("2026-03-16T15:00:00.000Z"),
          reason: "MAINTENANCE",
        },
      ],
    }),
    ...overrides,
  };
}

test("Pitch owner calendar derives counts from schedules and real conflicts across DST", async () => {
  const service = new PitchCalendarService(
    repository(),
    () => new Date("2026-03-08T00:00:00.000Z"),
  );
  const month = await service.getMonth("owner", "place-1", "field-1", { month: "2026-03" });
  const springForward = month.days.find((day) => day.date === "2026-03-08");
  const freeBooking = month.days.find((day) => day.date === "2026-03-15");
  assert.deepEqual(springForward, {
    date: "2026-03-08",
    availableCount: 1,
    reservedCount: 1,
    reservedUnpaidCount: 1,
    reservedPaidCount: 0,
    confirmedFreeCount: 0,
    completedCount: 0,
    blockedCount: 0,
    closed: false,
  });
  assert.equal(freeBooking?.confirmedFreeCount, 1);
  assert.equal(freeBooking?.reservedUnpaidCount, 0);
  assert.equal(month.days.length, 31);
  assert.equal(month.timeZone, "America/New_York");
  assert.equal("paidCount" in month.days[7]!, false);
});

test("Pitch owner day view carries backend payment state with availability and blocks", async () => {
  const service = new PitchCalendarService(
    repository(),
    () => new Date("2026-03-08T00:00:00.000Z"),
  );
  const day = await service.getDay("owner", "place-1", "field-1", { date: "2026-03-08" });
  assert.deepEqual(
    day.slots.map((slot) => slot.status),
    ["RESERVED", "AVAILABLE"],
  );
  const available = day.slots.find((slot) => slot.status === "AVAILABLE");
  assert.deepEqual(
    available?.status === "AVAILABLE"
      ? {
          hourlyRateMinor: available.hourlyRateMinor,
          slotPriceMinor: available.slotPriceMinor,
          currency: available.currency,
        }
      : null,
    { hourlyRateMinor: 18_000, slotPriceMinor: 18_000, currency: "TND" },
  );
  assert.equal(
    day.slots[0]?.status === "RESERVED" ? day.slots[0].bookingId : null,
    "booking-paid-unknown",
  );
  assert.equal(day.slots[0]?.status === "RESERVED" ? day.slots[0].paymentStatus : null, "UNPAID");
  const invalid = await service.getDay("owner", "place-1", "field-1", { date: "2026-02-30" }).then(
    () => null,
    (error: unknown) => error,
  );
  assert.ok(invalid instanceof Error);
});

test("Pitch owner calendar fails closed when its resource is not in the owner's Place", async () => {
  const service = new PitchCalendarService(
    repository({ findOwnerCalendarSource: async () => null }),
  );
  await assert.rejects(
    service.getMonth("member", "place-1", "field-1", { month: "2026-03" }),
    (error: unknown) =>
      error instanceof Error && "code" in error && error.code === "PITCH_CALENDAR_NOT_FOUND",
  );
});

async function ownerSource(overrides: Record<string, unknown>) {
  const base = await repository().findOwnerCalendarSource("owner", "place-1", "field-1");
  assert.ok(base);
  return { ...base, ...overrides };
}

test("Pitch owner calendar reports every missing setup item without changing bookability reasons", async () => {
  const service = new PitchCalendarService(
    repository({
      findOwnerCalendarSource: async () =>
        ownerSource({
          countryCode: null,
          timeZone: null,
          baseRateMinor: null,
          currency: null,
          schedules: [],
        }),
    }),
    () => new Date("2026-03-08T00:00:00.000Z"),
  );
  const month = await service.getMonth("owner", "place-1", "field-1", { month: "2026-03" });
  assert.equal(month.bookable, false);
  assert.equal(month.unavailableReason, "SETUP_INCOMPLETE");
  assert.deepEqual(month.setupMissing, [
    "COUNTRY",
    "TIMEZONE",
    "BASE_RATE",
    "CURRENCY",
    "SCHEDULE",
  ]);
});

test("Pitch owner calendar treats missing opening hours as guidance that never gates bookability", async () => {
  const service = new PitchCalendarService(
    repository({ findOwnerCalendarSource: async () => ownerSource({ schedules: [] }) }),
    () => new Date("2026-03-08T00:00:00.000Z"),
  );
  const month = await service.getMonth("owner", "place-1", "field-1", { month: "2026-03" });
  assert.equal(month.bookable, true);
  assert.equal(month.unavailableReason, null);
  assert.deepEqual(month.setupMissing, ["SCHEDULE"]);
  const day = await service.getDay("owner", "place-1", "field-1", { date: "2026-03-08" });
  assert.deepEqual(day.setupMissing, ["SCHEDULE"]);
});

test("Pitch owner calendar reports an empty setup list for a fully configured field", async () => {
  const service = new PitchCalendarService(
    repository(),
    () => new Date("2026-03-08T00:00:00.000Z"),
  );
  const month = await service.getMonth("owner", "place-1", "field-1", { month: "2026-03" });
  assert.deepEqual(month.setupMissing, []);
});

test("Pitch owner calendar keeps approval and archive reasons ahead of setup guidance", async () => {
  const service = new PitchCalendarService(
    repository({
      findOwnerCalendarSource: async () =>
        ownerSource({ pitchApproved: false, baseRateMinor: null }),
    }),
    () => new Date("2026-03-08T00:00:00.000Z"),
  );
  const month = await service.getMonth("owner", "place-1", "field-1", { month: "2026-03" });
  assert.equal(month.unavailableReason, "PITCH_NOT_APPROVED");
  assert.deepEqual(month.setupMissing, ["BASE_RATE"]);
});
