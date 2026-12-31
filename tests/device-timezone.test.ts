import assert from "node:assert/strict";
import test from "node:test";
import {
  detectDeviceTimezone,
  deviceTimezone,
  isIanaTimezone,
} from "../packages/frontend/src/time/device-timezone";
import * as athletesTime from "../packages/frontend/src/athletes/athletes-calendar-time";

function withResolvedZone<T>(zone: string | undefined, run: () => T): T {
  const original = Intl.DateTimeFormat.prototype.resolvedOptions;
  Intl.DateTimeFormat.prototype.resolvedOptions = function () {
    return { ...original.call(this), timeZone: zone as string };
  };
  try {
    return run();
  } finally {
    Intl.DateTimeFormat.prototype.resolvedOptions = original;
  }
}

test("a genuine UTC report is detected, while a missing or invalid report is unavailable", () => {
  assert.deepEqual(withResolvedZone("UTC", detectDeviceTimezone), {
    kind: "detected",
    timezone: "UTC",
  });
  assert.deepEqual(withResolvedZone(undefined, detectDeviceTimezone), { kind: "unavailable" });
  assert.deepEqual(withResolvedZone("Mars/Olympus", detectDeviceTimezone), {
    kind: "unavailable",
  });
  // The legacy resolver keeps its UTC fallback for Athletes Calendar.
  assert.equal(withResolvedZone(undefined, deviceTimezone), "UTC");
});

test("Athletes keeps its resolver exports from the single shared implementation", () => {
  assert.equal(athletesTime.deviceTimezone, deviceTimezone);
  assert.equal(athletesTime.isIanaTimezone, isIanaTimezone);
});

test("an alias zone resolves through its canonical form", () => {
  assert.equal(isIanaTimezone("Asia/Calcutta"), true);
});

test("the shared time module has no Places contract dependency", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile("packages/frontend/src/time/device-timezone.ts", "utf8");
  assert.doesNotMatch(source, /@hooma\/contracts\/places/);
});
