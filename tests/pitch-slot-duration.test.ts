import assert from "node:assert/strict";
import test from "node:test";
import { adjustPitchSlotDuration } from "../packages/frontend/src/pitch/pitch-slot-duration.ts";

test("owner rental slots increase and decrease in half-hour steps", () => {
  assert.equal(adjustPitchSlotDuration(30, 1), 60);
  assert.equal(adjustPitchSlotDuration(60, 1), 90);
  assert.equal(adjustPitchSlotDuration(90, -1), 60);
  assert.equal(adjustPitchSlotDuration(120, 1), 150);
  assert.equal(adjustPitchSlotDuration(30, -1), 30);
  assert.equal(adjustPitchSlotDuration(1440, 1), 1440);
  assert.equal(adjustPitchSlotDuration(45, 1), 60);
  assert.equal(adjustPitchSlotDuration(45, -1), 30);
});
