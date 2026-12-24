import assert from "node:assert/strict";
import test from "node:test";
import { trainingResultSchema } from "@hooma/contracts/training";

const result = { itemIndex: 0, round: 0, value: 1_800 };
const accepts = (over: object) => trainingResultSchema.safeParse({ ...result, ...over }).success;

test("a run carries its distance and kilometre splits", () => {
  const run = { ...result, distanceMeters: 5_012, splitSeconds: [330, 328, 335, 340, 325] };
  assert.deepEqual(trainingResultSchema.parse(run), run);
  assert.deepEqual(trainingResultSchema.parse(result), result);
});

test("run totals are bounded", () => {
  assert.ok(accepts({ distanceMeters: 500_000, splitSeconds: Array(100).fill(300) }));
  assert.ok(!accepts({ distanceMeters: 500_001 }));
  assert.ok(!accepts({ distanceMeters: -1 }));
  assert.ok(!accepts({ distanceMeters: 12.5 }));
  assert.ok(!accepts({ splitSeconds: Array(101).fill(300) }));
  assert.ok(!accepts({ splitSeconds: [0] }));
});
