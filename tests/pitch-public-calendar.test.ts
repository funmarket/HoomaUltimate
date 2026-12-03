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
    resourceName: "Field 1 · 5v5",
    slotDurationMinutes: 60,
    baseRateMinor: 3500,
    currency: "TND",
    resourceArchived: false,
    pitchApproved: true,
    timeZone: "Africa/Tunis",
    schedules: [{ weekday: "TUESDAY", startMinute: 600, endMinute: 780 }],
  };
  const repository: PitchCalendarRepository = {
    findOwnerCalendarSource: async () => source,
    findPublicCalendarSource: async () => source,
    listPublicCalendarConflicts: async () => ({
      bookings: [
        {
          startsAt: new Date("2026-12-01T10:00:00.000Z"),
          endsAt: new Date("2026-12-01T11:00:00.000Z"),
        },
      ],
      blocks: [
        {
          startsAt: new Date("2026-12-01T11:00:00.000Z"),
          endsAt: new Date("2026-12-01T12:00:00.000Z"),
        },
      ],
    }),
    listCalendarEvents: async () => {
      throw new Error("Public projection must not read private booking details");
    },
  };

  const month = await new PitchCalendarService(repository).getPublicMonth("place-1", "field-1", {
    month: "2026-12",
  });
  assert.deepEqual(month.days[0], {
    date: "2026-12-01",
    status: "AVAILABLE",
    availableCount: 1,
  });
  assert.equal(JSON.stringify(month).includes("private-booking-id"), false);
  assert.equal(JSON.stringify(month).includes("UNPAID"), false);
  assert.equal(JSON.stringify(month).includes("PRIVATE_EVENT"), false);
  assert.deepEqual(Object.keys(month.days[0]!).sort(), ["availableCount", "date", "status"]);
});
