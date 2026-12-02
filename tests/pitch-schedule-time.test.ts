import assert from "node:assert/strict";
import test from "node:test";
import {
  expandPitchScheduleInterval,
  pitchIntervalsOverlap,
  pitchWeekdayForVenueDate,
} from "../apps/api/src/modules/pitch/application/pitch-schedule-time.js";

test("Pitch venue-local weekly windows resolve into UTC instants across DST and midnight", () => {
  assert.equal(pitchWeekdayForVenueDate("2026-03-08"), "SUNDAY");
  assert.equal(pitchWeekdayForVenueDate("2026-02-30"), null);
  assert.deepEqual(
    expandPitchScheduleInterval({
      venueDate: "2026-03-07",
      startMinute: 1380,
      endMinute: 1440,
      timeZone: "America/New_York",
    }),
    {
      startsAt: new Date("2026-03-08T04:00:00.000Z"),
      endsAt: new Date("2026-03-08T05:00:00.000Z"),
    },
  );
  assert.deepEqual(
    expandPitchScheduleInterval({
      venueDate: "2026-03-08",
      startMinute: 90,
      endMinute: 240,
      timeZone: "America/New_York",
    }),
    {
      startsAt: new Date("2026-03-08T06:30:00.000Z"),
      endsAt: new Date("2026-03-08T08:00:00.000Z"),
    },
  );
  assert.equal(
    expandPitchScheduleInterval({
      venueDate: "2026-03-08",
      startMinute: 150,
      endMinute: 240,
      timeZone: "America/New_York",
    }),
    null,
    "a nonexistent spring-forward local start does not get shifted silently",
  );
  assert.deepEqual(
    expandPitchScheduleInterval({
      venueDate: "2026-11-01",
      startMinute: 90,
      endMinute: 105,
      timeZone: "America/New_York",
    }),
    {
      startsAt: new Date("2026-11-01T05:30:00.000Z"),
      endsAt: new Date("2026-11-01T06:45:00.000Z"),
    },
    "repeated fall-back starts use the earlier instant and ends use the later instant",
  );
  assert.equal(
    expandPitchScheduleInterval({
      venueDate: "2026-11-01",
      startMinute: 60,
      endMinute: 180,
      timeZone: "Not/A_Timezone",
    }),
    null,
  );
});

test("Pitch booking ranges use half-open overlap boundaries", () => {
  assert.equal(
    pitchIntervalsOverlap(
      new Date("2030-01-01T10:00:00.000Z"),
      new Date("2030-01-01T11:00:00.000Z"),
      new Date("2030-01-01T11:00:00.000Z"),
      new Date("2030-01-01T12:00:00.000Z"),
    ),
    false,
  );
  assert.equal(
    pitchIntervalsOverlap(
      new Date("2030-01-01T10:00:00.000Z"),
      new Date("2030-01-01T11:00:00.000Z"),
      new Date("2030-01-01T10:59:59.999Z"),
      new Date("2030-01-01T12:00:00.000Z"),
    ),
    true,
  );
});
