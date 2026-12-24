import assert from "node:assert/strict";
import test from "node:test";
import { createBrowserDeviceLocation } from "../packages/frontend/src/maps/device/browser-device-location.ts";
import { startFollowing } from "../packages/frontend/src/maps/device/follow-device-location.ts";
import { createTelegramDeviceLocation } from "../packages/frontend/src/maps/device/telegram-device-location.ts";
import type { DeviceLocationAdapter } from "../packages/frontend/src/maps/device/device-location.ts";

const options = { maximumAccuracyMeters: 30, gapAfterMs: 10_000 };

function fixture(t: import("node:test").TestContext) {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
  let watch: Parameters<DeviceLocationAdapter["follow"]> | undefined;
  let stops = 0;
  const events: unknown[][] = [];
  const stop = startFollowing(
    options,
    {
      onFix: (location) => events.push(["fix", location.coordinates.latitude]),
      onGap: (since) => events.push(["gap", since]),
      onResume: (location) => events.push(["resume", location.coordinates.latitude]),
      onFailure: (reason) => events.push(["failure", reason]),
    },
    {
      acquire: () => assert.fail("following must not use one-shot acquisition"),
      observePermission: () => () => {},
      follow(...args) {
        watch = args;
        return () => stops++;
      },
    },
  );
  const fix = (latitude: number, accuracy = 8) =>
    watch![1]({ coords: { latitude, longitude: 10, accuracy }, timestamp: Date.now() });
  return { events, stop, fix, watch: () => watch!, stops: () => stops };
}

test("following asks for fresh high-accuracy fixes and delivers each accepted one", (t) => {
  const f = fixture(t);
  assert.deepEqual(f.watch()[0], { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 });
  f.fix(36.1);
  t.mock.timers.tick(1_000);
  f.fix(36.2);
  assert.deepEqual(f.events, [
    ["fix", 36.1],
    ["fix", 36.2],
  ]);
});

test("inaccurate and repeated fixes are dropped", (t) => {
  const f = fixture(t);
  f.fix(36.1, 31);
  f.fix(36.2);
  f.fix(36.3);
  assert.deepEqual(f.events, [["fix", 36.2]]);
});

test("silence is reported once as a gap, and the next fix resumes", (t) => {
  const f = fixture(t);
  f.fix(36.1);
  t.mock.timers.tick(25_000);
  f.fix(36.2);
  assert.deepEqual(f.events, [
    ["fix", 36.1],
    ["gap", 1_000],
    ["resume", 36.2],
    ["fix", 36.2],
  ]);
});

test("a fix that beats the gap timer after a sleeping screen still reports the gap", (t) => {
  const f = fixture(t);
  f.fix(36.1);
  // The clock moved while the page slept; its timers have not run.
  t.mock.timers.setTime(120_000);
  f.fix(36.2);
  assert.deepEqual(f.events, [
    ["fix", 36.1],
    ["gap", 1_000],
    ["resume", 36.2],
    ["fix", 36.2],
  ]);
});

test("a timeout is reported and following continues; a refusal ends it", (t) => {
  const f = fixture(t);
  f.watch()[2]("TIMEOUT");
  f.fix(36.1);
  f.watch()[2]("PERMISSION_DENIED");
  t.mock.timers.tick(1_000);
  f.fix(36.2);
  t.mock.timers.tick(60_000);
  assert.deepEqual(f.events, [
    ["failure", "TIMEOUT"],
    ["fix", 36.1],
    ["failure", "PERMISSION_DENIED"],
  ]);
  assert.equal(f.stops(), 1);
});

test("a refusal that arrives before the watch exists still releases it", () => {
  let released = 0;
  startFollowing(
    options,
    { onFix: () => {}, onGap: () => {}, onResume: () => {}, onFailure: () => {} },
    {
      acquire: () => {},
      observePermission: () => () => {},
      follow(_options, _onPosition, onFailure) {
        onFailure("PERMISSION_DENIED");
        return () => released++;
      },
    },
  );
  assert.equal(released, 1);
});

test("stop releases the watch once and silences everything", (t) => {
  const f = fixture(t);
  f.fix(36.1);
  f.stop();
  f.stop();
  t.mock.timers.tick(60_000);
  f.fix(36.2);
  f.watch()[2]("UNAVAILABLE");
  assert.deepEqual(f.events, [["fix", 36.1]]);
  assert.equal(f.stops(), 1);
});

test("the browser adapter watches and clears the watch", () => {
  const cleared: number[] = [];
  const codes: string[] = [];
  let fail: PositionErrorCallback | null | undefined;
  const adapter = createBrowserDeviceLocation({
    geolocation: {
      getCurrentPosition: () => {},
      watchPosition: (_position, error) => {
        fail = error;
        return 7;
      },
      clearWatch: (id) => cleared.push(id),
    },
  });
  const stop = adapter.follow(
    { enableHighAccuracy: true, maximumAge: 0, timeout: 1 },
    () => {},
    (reason) => codes.push(reason),
  );
  fail!({ code: 3 } as GeolocationPositionError);
  stop();
  assert.deepEqual([codes, cleared], [["TIMEOUT"], [7]]);
});

test("the Telegram adapter polls one position at a time until stopped", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000 });
  let requests = 0;
  const positions: number[] = [];
  const adapter = createTelegramDeviceLocation({
    LocationManager: {
      isInited: true,
      isLocationAvailable: true,
      isAccessRequested: true,
      isAccessGranted: true,
      init: () => {},
      getLocation(callback) {
        requests++;
        callback({ latitude: requests, longitude: 10, horizontal_accuracy: 5 });
      },
    },
  });
  const stop = adapter.follow(
    { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 },
    (position) => positions.push(position.coords.latitude),
    () => assert.fail("no failure expected"),
  );
  t.mock.timers.tick(2_000);
  t.mock.timers.tick(2_000);
  stop();
  t.mock.timers.tick(20_000);
  assert.deepEqual(positions, [1, 2, 3]);
});
