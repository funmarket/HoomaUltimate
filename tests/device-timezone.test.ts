import assert from "node:assert/strict";
import test from "node:test";
import {
  detectDeviceTimezone,
  deviceTimezone,
  isIanaTimezone,
} from "../packages/frontend/src/time/device-timezone";
import {
  countryForTimeZone,
  detectedVenueLocation,
} from "../packages/frontend/src/places/venue-timezone";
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

test("a country is derived only when exactly one country owns the zone", () => {
  assert.equal(countryForTimeZone("Africa/Tunis"), "TN");
  assert.equal(countryForTimeZone("Europe/Paris"), "FR");
  assert.equal(countryForTimeZone("UTC"), null);
  assert.equal(countryForTimeZone("Mars/Olympus"), null);
});

test("an alias zone resolves through its canonical form", () => {
  assert.equal(isIanaTimezone("Asia/Calcutta"), true);
  const canonical = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Calcutta",
  }).resolvedOptions().timeZone;
  assert.equal(countryForTimeZone("Asia/Calcutta"), countryForTimeZone(canonical));
});

test("when the runtime cannot enumerate zones by region, no country is guessed", () => {
  const proto = Intl.Locale.prototype as unknown as Record<string, unknown>;
  const descriptors = ["getTimeZones", "timeZones"].map(
    (key) => [key, Object.getOwnPropertyDescriptor(proto, key)] as const,
  );
  for (const [key] of descriptors)
    Object.defineProperty(proto, key, { value: undefined, configurable: true });
  try {
    assert.equal(countryForTimeZone("Africa/Tunis"), null);
  } finally {
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(proto, key, descriptor);
      else Reflect.deleteProperty(proto, key);
    }
  }
});

test("the shared time module has no Places contract dependency", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile("packages/frontend/src/time/device-timezone.ts", "utf8");
  assert.doesNotMatch(source, /@hooma\/contracts\/places/);
});

test("a venue location is proposed only for a reliably detected, single-country zone", () => {
  assert.deepEqual(withResolvedZone("Africa/Tunis", detectedVenueLocation), {
    countryCode: "TN",
    timezone: "Africa/Tunis",
  });
  assert.equal(withResolvedZone("UTC", detectedVenueLocation), null);
  assert.equal(withResolvedZone(undefined, detectedVenueLocation), null);
});
