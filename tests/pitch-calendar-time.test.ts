import assert from "node:assert/strict";
import test from "node:test";
import {
  pitchCalendarDateKey,
  pitchCalendarMonth,
  pitchVenueLocalDateTimeToIso,
  shiftPitchCalendarDate,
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

test("Pitch calendar date navigation handles month and year boundaries", () => {
  assert.equal(shiftPitchCalendarDate("2026-12-29", 7), "2027-01-05");
  assert.equal(shiftPitchCalendarDate("2027-01-03", -7), "2026-12-27");
  assert.equal(pitchCalendarMonth("2026-11-30"), "2026-11");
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
