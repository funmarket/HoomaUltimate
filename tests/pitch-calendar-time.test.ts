import assert from "node:assert/strict";
import test from "node:test";
import {
  pitchCalendarDateKey,
  pitchCalendarMonthCells,
  pitchCalendarMonth,
  pitchVenueLocalDateTimeToIso,
  shiftPitchCalendarMonth,
} from "../packages/frontend/src/pitch/pitch-calendar-time.js";

test("Pitch calendar groups UTC instants by venue-local date across midnight and DST", () => {
  assert.equal(
    pitchCalendarDateKey(new Date("2026-03-08T06:30:00.000Z"), "America/New_York"),
    "2026-03-08",
  );
  assert.equal(
    pitchCalendarDateKey(new Date("2026-03-08T08:30:00.000Z"), "America/New_York"),
    "2026-03-08",
  );
  assert.equal(
    pitchCalendarDateKey(new Date("2026-03-01T00:30:00.000Z"), "Africa/Tunis"),
    "2026-03-01",
  );
});

test("Pitch calendar month navigation handles year boundaries and stable cell dates", () => {
  assert.equal(shiftPitchCalendarMonth("2026-12", 1), "2027-01");
  assert.equal(shiftPitchCalendarMonth("2027-01", -1), "2026-12");
  assert.equal(pitchCalendarMonth("2026-11-30"), "2026-11");
  const cells = pitchCalendarMonthCells("2026-11");
  assert.equal(cells.length % 7, 0);
  assert.equal(cells.includes("2026-11-01"), true);
  assert.equal(cells.includes("2026-11-30"), true);
});

test("Pitch block form converts venue-local times and rejects DST gaps or ambiguous times", () => {
  assert.deepEqual(pitchVenueLocalDateTimeToIso("2026-12-01T10:30", "Africa/Tunis"), {
    kind: "OK",
    iso: "2026-12-01T09:30:00.000Z",
  });
  assert.deepEqual(pitchVenueLocalDateTimeToIso("2026-03-08T02:30", "America/New_York"), {
    kind: "NONEXISTENT",
  });
  assert.deepEqual(pitchVenueLocalDateTimeToIso("2026-11-01T01:30", "America/New_York"), {
    kind: "AMBIGUOUS",
  });
});
