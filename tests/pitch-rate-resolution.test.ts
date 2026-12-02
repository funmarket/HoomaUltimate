import assert from "node:assert/strict";
import test from "node:test";
import { pitchRateRuleSetSchema } from "@hooma/contracts/pitch";
import { resolvePitchRate } from "../apps/api/src/modules/pitch/application/pitch-rate-policy.js";

test("Pitch hourly rate resolution applies peak windows at half-open boundaries", () => {
  const rules = [
    { weekday: "SATURDAY" as const, startMinute: 600, endMinute: 720, priceMinor: 12_345 },
  ];
  assert.equal(
    resolvePitchRate({ baseRateMinor: 8_750, rules, weekday: "SATURDAY", localMinute: 599 }),
    8_750,
  );
  assert.equal(
    resolvePitchRate({ baseRateMinor: 8_750, rules, weekday: "SATURDAY", localMinute: 600 }),
    12_345,
  );
  assert.equal(
    resolvePitchRate({ baseRateMinor: 8_750, rules, weekday: "SATURDAY", localMinute: 719 }),
    12_345,
  );
  assert.equal(
    resolvePitchRate({ baseRateMinor: 8_750, rules, weekday: "SATURDAY", localMinute: 720 }),
    8_750,
  );
  assert.equal(
    resolvePitchRate({ baseRateMinor: null, rules: [], weekday: "MONDAY", localMinute: 600 }),
    null,
  );
  assert.equal(
    resolvePitchRate({ baseRateMinor: 1_234, rules: [], weekday: "MONDAY", localMinute: 600 }),
    1_234,
    "TND minor-unit rates stay exact integers without a floating conversion",
  );
});

test("Pitch rate rules allow adjacent windows and reject overlaps and invalid boundaries", () => {
  assert.equal(
    pitchRateRuleSetSchema.safeParse([
      { weekday: "MONDAY", startMinute: 540, endMinute: 720, priceMinor: 9_000 },
      { weekday: "MONDAY", startMinute: 720, endMinute: 900, priceMinor: 10_000 },
    ]).success,
    true,
  );
  assert.equal(
    pitchRateRuleSetSchema.safeParse([
      { weekday: "MONDAY", startMinute: 540, endMinute: 720, priceMinor: 9_000 },
      { weekday: "MONDAY", startMinute: 719, endMinute: 900, priceMinor: 10_000 },
    ]).success,
    false,
  );
  assert.equal(
    pitchRateRuleSetSchema.safeParse([
      { weekday: "MONDAY", startMinute: 900, endMinute: 900, priceMinor: 5_000 },
    ]).success,
    false,
  );
});
