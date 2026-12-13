import assert from "node:assert/strict";
import test from "node:test";
import {
  instantToZonedInput,
  zonedInputToInstant,
} from "../packages/frontend/src/time/zoned-wall-time.js";

test("a zone's wall clock converts to an instant and back without using the device zone", () => {
  const result = zonedInputToInstant("2026-12-20T09:00", "Africa/Tunis");
  assert.deepEqual(result, { kind: "OK", iso: "2026-12-20T08:00:00.000Z" });
  assert.equal(instantToZonedInput("2026-12-20T08:00:00.000Z", "Africa/Tunis"), "2026-12-20T09:00");
});

test("skipped and repeated wall times are refused rather than guessed", () => {
  assert.equal(zonedInputToInstant("2026-03-08T02:30", "America/New_York").kind, "NONEXISTENT");
  assert.equal(zonedInputToInstant("2026-11-01T01:30", "America/New_York").kind, "AMBIGUOUS");
  assert.equal(zonedInputToInstant("not a time", "Africa/Tunis").kind, "INVALID");
});
