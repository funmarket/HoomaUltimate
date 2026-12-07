import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { createBrowserDeviceLocation } from "../packages/frontend/src/maps/device/browser-device-location.ts";
import { createDeviceLocationSession } from "../packages/frontend/src/maps/device/device-location-session.ts";
import type {
  DeviceLocationAdapter,
  LocationAcquisitionOptions,
  LocationPermissionState,
} from "../packages/frontend/src/maps/device/device-location.ts";

const recent: LocationAcquisitionOptions = {
  freshness: "RECENT_ALLOWED",
  maximumAgeMs: 200,
  timeoutMs: 500,
  highAccuracy: false,
};

const fresh: LocationAcquisitionOptions = {
  ...recent,
  freshness: "FRESH_REQUIRED",
  highAccuracy: true,
};

function fixture() {
  let time = 1_000;
  let permissionListener: ((permission: LocationPermissionState) => void) | undefined;
  const pending: Parameters<DeviceLocationAdapter["acquire"]>[] = [];
  const session = createDeviceLocationSession(
    {
      acquire: (...args) => void pending.push(args),
      observePermission(listener) {
        permissionListener = listener;
        listener("GRANTED");
        return () => {
          permissionListener = undefined;
        };
      },
    },
    () => time,
  );

  return {
    session,
    pending,
    permission: (state: LocationPermissionState) => permissionListener?.(state),
    observing: () => permissionListener !== undefined,
    advance: (ms: number) => (time += ms),
    position: (latitude = 0, accuracy = 12.345) => ({
      coords: { latitude, longitude: 10.1815123456789, accuracy },
      timestamp: time,
    }),
  };
}

test("compatible callers share one acquisition and receive exact coordinates, accuracy and timestamp", async () => {
  const { session, pending, position } = fixture();
  const first = session.acquire(recent);
  const second = session.acquire({ ...recent });
  assert.equal(pending.length, 1);
  assert.deepEqual(pending[0]![0], { timeout: 500, maximumAge: 200, enableHighAccuracy: false });
  const fix = position();
  pending[0]![1](fix);
  const expected = {
    ok: true,
    location: {
      coordinates: { latitude: fix.coords.latitude, longitude: fix.coords.longitude },
      accuracyMeters: fix.coords.accuracy,
      acquiredAt: fix.timestamp,
    },
  };
  assert.deepEqual(await first, expected);
  assert.deepEqual(await second, expected);
  assert.deepEqual(await session.acquire(recent), expected);
  assert.equal(pending.length, 1);
  session.dispose();
});

test("fresh policy bypasses recent fixes and rejects a pre-request timestamp", async () => {
  const { session, pending, advance, position } = fixture();
  const original = session.acquire(recent);
  const cached = position(36);
  pending[0]![1](cached);
  await original;
  advance(1);
  const requested = session.acquire(fresh);
  assert.equal(pending[1]![0].maximumAge, 0);
  assert.equal(pending[1]![0].enableHighAccuracy, true);
  pending[1]![1](cached);
  assert.deepEqual(await requested, { ok: false, reason: "STALE_POSITION" });
  const retry = session.acquire(fresh);
  pending[2]![1](position(37));
  assert.equal((await retry).ok, true);
  session.dispose();
});

test("strict-fresh callers sharing an acquisition each require a fix captured since their request", async () => {
  const { session, pending, advance, position } = fixture();
  const first = session.acquire(fresh);
  advance(1);
  const earlierFix = position(36);
  advance(1);
  const second = session.acquire(fresh);
  assert.equal(pending.length, 1);
  pending[0]![1](earlierFix);

  const firstResult = await first;
  assert.ok(firstResult.ok);
  assert.equal(firstResult.location.acquiredAt, earlierFix.timestamp);
  assert.deepEqual(await second, { ok: false, reason: "STALE_POSITION" });

  const retry = session.acquire(fresh);
  advance(1);
  const joinedRetry = session.acquire(fresh);
  assert.equal(pending.length, 2);
  const newerFix = position(37);
  pending[1]![1](newerFix);
  const retryResult = await retry;
  assert.ok(retryResult.ok);
  assert.equal(retryResult.location.acquiredAt, newerFix.timestamp);
  assert.deepEqual(await joinedRetry, retryResult);
  session.dispose();
});

test("different policies do not share native work and expired recent fixes are rejected", async () => {
  const { session, pending, position, advance } = fixture();
  const first = session.acquire(recent);
  const second = session.acquire({ ...recent, timeoutMs: 300 });
  assert.equal(pending.length, 2);
  pending[1]![1](position(37));
  await second;
  pending[0]![1](position(36));
  await first;
  const cached = await session.acquire(recent);
  assert.ok(cached.ok);
  assert.equal(cached.location.coordinates.latitude, 37);
  const expired = position();
  advance(201);
  const newAcquisition = session.acquire(recent);
  assert.equal(pending.length, 3);
  pending[2]![1](expired);
  assert.deepEqual(await newAcquisition, { ok: false, reason: "STALE_POSITION" });
  session.dispose();
});

test("cancellation detaches one caller and ignores late callbacks from abandoned acquisitions", async () => {
  const { session, pending, position } = fixture();
  const abort = new AbortController();
  const staying = new AbortController();
  const cancelled = session.acquire(recent, abort.signal);
  const shared = session.acquire(recent, staying.signal);
  abort.abort();
  assert.deepEqual(await cancelled, { ok: false, reason: "CANCELLED" });
  pending[0]![1](position(36));
  assert.equal((await shared).ok, true);
  assert.equal(getEventListeners(abort.signal, "abort").length, 0);
  assert.equal(getEventListeners(staying.signal, "abort").length, 0);

  const superseded = new AbortController();
  const old = session.acquire(fresh, superseded.signal);
  superseded.abort();
  const replacement = session.acquire(fresh);
  pending[1]![1](position(38));
  pending[2]![1](position(37));
  assert.deepEqual(await old, { ok: false, reason: "CANCELLED" });
  const selected = await replacement;
  assert.ok(selected.ok);
  assert.equal(selected.location.coordinates.latitude, 37);
  session.dispose();
});

test("invalid coordinates and metadata are rejected and poor accuracy has a typed result", async () => {
  const { session, pending, position } = fixture();
  const invalid = [
    position(91),
    position(NaN),
    position(0, Infinity),
    position(0, -1),
    { ...position(), timestamp: NaN },
    { ...position(), timestamp: position().timestamp + 1 },
  ];
  for (const [index, fix] of invalid.entries()) {
    const attempt = session.acquire(fresh);
    pending[index]![1](fix);
    assert.deepEqual(await attempt, { ok: false, reason: "INVALID_POSITION" });
  }
  const imprecise = session.acquire({ ...fresh, maximumAccuracyMeters: 10 });
  pending[invalid.length]![1](position(0, 11));
  assert.deepEqual(await imprecise, { ok: false, reason: "LOW_ACCURACY" });
  session.dispose();
});

test("revocation clears the cache and cancels incompatible in-flight work", async () => {
  const { session, pending, permission, position } = fixture();
  const first = session.acquire(recent);
  pending[0]![1](position(36));
  await first;
  const inFlight = session.acquire(fresh);
  permission("DENIED");
  pending[1]![1](position(38));
  assert.deepEqual(await inFlight, { ok: false, reason: "PERMISSION_DENIED" });
  assert.equal(session.getPermission(), "DENIED");
  permission("GRANTED");
  const afterRegrant = session.acquire(recent);
  assert.equal(pending.length, 3);
  pending[2]![1](position(37));
  assert.equal((await afterRegrant).ok, true);
  session.dispose();
});

test("revocation invalidates completed fixes still waiting to reach callers", async () => {
  const { session, pending, permission, position } = fixture();
  const request = session.acquire(recent);
  pending[0]![1](position());
  const cached = session.acquire(recent);
  permission("PROMPT");
  permission("GRANTED");
  assert.deepEqual(await request, { ok: false, reason: "CANCELLED" });
  assert.deepEqual(await cached, { ok: false, reason: "CANCELLED" });
  session.dispose();
});

test("without an observable permission grant, recent fixes go through browser permission checks", async () => {
  let browserRequests = 0;
  const session = createDeviceLocationSession(
    {
      acquire(_options, onPosition) {
        browserRequests++;
        onPosition({ coords: { latitude: 0, longitude: 0, accuracy: 1 }, timestamp: 1_000 });
      },
      observePermission: () => () => {},
    },
    () => 1_000,
  );
  assert.equal((await session.acquire(recent)).ok, true);
  assert.equal((await session.acquire(recent)).ok, true);
  assert.equal(browserRequests, 2);
  session.dispose();
});

test("disposal removes permission observers and discards pending results across sessions", async () => {
  const { session, pending, observing, permission, position } = fixture();
  let updates = 0;
  const unsubscribe = session.subscribePermission(() => updates++);
  assert.equal(updates, 1);
  unsubscribe();
  permission("PROMPT");
  assert.equal(updates, 1);
  const request = session.acquire(recent);
  session.dispose();
  assert.equal(observing(), false);
  pending[0]![1](position());
  assert.deepEqual(await request, { ok: false, reason: "CANCELLED" });
  assert.deepEqual(await session.acquire(recent), { ok: false, reason: "CANCELLED" });
  const replacement = fixture();
  const newRequest = replacement.session.acquire(recent);
  assert.equal(replacement.pending.length, 1);
  replacement.session.dispose();
  await newRequest;
});

test("browser adapter distinguishes unsupported, denial, unavailable and timeout", async () => {
  const unsupported = createDeviceLocationSession(createBrowserDeviceLocation({}));
  assert.deepEqual(await unsupported.acquire(recent), { ok: false, reason: "UNSUPPORTED" });
  assert.equal(unsupported.getPermission(), "UNAVAILABLE");
  unsupported.dispose();

  for (const [code, reason] of [
    [1, "PERMISSION_DENIED"],
    [2, "UNAVAILABLE"],
    [3, "TIMEOUT"],
  ] as const) {
    const session = createDeviceLocationSession(
      createBrowserDeviceLocation({
        geolocation: {
          getCurrentPosition: (_success, error) =>
            error?.({
              code,
              message: "",
              PERMISSION_DENIED: 1,
              POSITION_UNAVAILABLE: 2,
              TIMEOUT: 3,
            }),
        },
      }),
    );
    assert.equal(session.getPermission(), "UNKNOWN");
    assert.deepEqual(await session.acquire(recent), { ok: false, reason });
    if (code === 1) assert.equal(session.getPermission(), "DENIED");
    session.dispose();
  }
});

test("the browser adapter forwards the native position and preserves the geolocation receiver", async () => {
  const fix = { latitude: 0, longitude: -180, accuracy: 5 };
  const geolocation = {
    getCurrentPosition(
      success: PositionCallback,
      _error?: PositionErrorCallback | null,
      options?: PositionOptions,
    ) {
      assert.equal(this, geolocation);
      assert.deepEqual(options, { enableHighAccuracy: true, maximumAge: 0, timeout: 500 });
      success({
        coords: {
          ...fix,
          altitude: null,
          altitudeAccuracy: null,
          heading: null,
          speed: null,
          toJSON: () => fix,
        },
        timestamp: 1_000,
        toJSON: () => ({ coords: fix, timestamp: 1_000 }),
      });
    },
  };
  const session = createDeviceLocationSession(
    createBrowserDeviceLocation({ geolocation }),
    () => 1_000,
  );
  assert.deepEqual(await session.acquire(fresh), {
    ok: true,
    location: {
      coordinates: { latitude: 0, longitude: -180 },
      accuracyMeters: 5,
      acquiredAt: 1_000,
    },
  });
  session.dispose();
});

test("a disposed browser permission query does not attach a late listener", async () => {
  let resolveStatus!: (status: PermissionStatus) => void;
  let subscriptions = 0;
  const adapter = createBrowserDeviceLocation({
    geolocation: { getCurrentPosition() {} },
    permissions: { query: () => new Promise((resolve) => (resolveStatus = resolve)) },
  });
  const session = createDeviceLocationSession(adapter);
  session.subscribePermission(() => assert.fail("disposed query must not emit an update"));
  session.dispose();
  resolveStatus({
    state: "granted",
    addEventListener: () => subscriptions++,
  } as unknown as PermissionStatus);
  await Promise.resolve();
  assert.equal(subscriptions, 0);
});
