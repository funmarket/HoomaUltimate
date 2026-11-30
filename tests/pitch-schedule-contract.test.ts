import assert from "node:assert/strict";
import test from "node:test";
import {
  pitchResourceScheduleReplaceSchema,
  pitchScheduleBlockCreateSchema,
} from "@hooma/contracts/pitch";

test("Pitch weekly schedule accepts adjacent local windows and rejects overlap and overnight rows", () => {
  assert.equal(
    pitchResourceScheduleReplaceSchema.safeParse([
      { weekday: "MONDAY", startMinute: 540, endMinute: 720 },
      { weekday: "MONDAY", startMinute: 720, endMinute: 1440 },
    ]).success,
    true,
  );
  assert.equal(
    pitchResourceScheduleReplaceSchema.safeParse([
      { weekday: "MONDAY", startMinute: 540, endMinute: 720 },
      { weekday: "MONDAY", startMinute: 719, endMinute: 800 },
    ]).success,
    false,
  );
  assert.equal(
    pitchResourceScheduleReplaceSchema.safeParse([
      { weekday: "MONDAY", startMinute: 1320, endMinute: 60 },
    ]).success,
    false,
  );
});

test("Pitch dated blocks require valid positive offset-aware intervals", () => {
  assert.equal(
    pitchScheduleBlockCreateSchema.safeParse({
      startsAt: "2030-04-05T10:00:00-04:00",
      endsAt: "2030-04-05T11:00:00-04:00",
      reason: "PHONE_RESERVATION",
    }).success,
    true,
  );
  assert.equal(
    pitchScheduleBlockCreateSchema.safeParse({
      startsAt: "2030-04-05T10:00:00",
      endsAt: "2030-04-05T10:00:00",
      reason: "OWNER_BLOCK",
    }).success,
    false,
  );
});
