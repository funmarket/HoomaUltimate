import assert from "node:assert/strict";
import test from "node:test";
import {
  pitchReservationDuration,
  pitchReservationTargetFromCalendarSlot,
} from "../packages/frontend/src/pitch/pitch-reservation-target.ts";

test("restored reservation duration is a valid multiple of the original field slot", () => {
  const target = pitchReservationTargetFromCalendarSlot(
    { placeId: "pitch", placeName: "Pitch" },
    { resourceId: "field", resourceName: "Field" },
    {
      status: "AVAILABLE",
      startsAt: "2030-01-02T09:00:00Z",
      endsAt: "2030-01-02T10:30:00Z",
      localStart: "10:00",
      localEnd: "11:30",
      durationMinutes: 90,
      hourlyRateMinor: 60000,
      slotPriceMinor: 90000,
      currency: "TND",
    },
  );
  assert.equal(target.slotDurationMinutes, 90);
  assert.equal(pitchReservationDuration(target, "180"), 180);
  for (const invalid of [null, "", "-90", "0", "120", "90.5", "1441", "n/a"]) {
    assert.equal(pitchReservationDuration(target, invalid), 90);
  }
  assert.equal(pitchReservationDuration({ ...target, durationMinutes: 180 }, "270"), 270);
});
