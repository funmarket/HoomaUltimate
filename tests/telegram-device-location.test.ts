import assert from "node:assert/strict";
import test from "node:test";
import { createDeviceLocationSession } from "../packages/frontend/src/maps/device/device-location-session.ts";
import {
  createTelegramDeviceLocation,
  readTelegramLocationHost,
  type TelegramLocationData,
  type TelegramLocationHost,
  type TelegramLocationManager,
} from "../packages/frontend/src/maps/device/telegram-device-location.ts";

const request = {
  freshness: "FRESH_REQUIRED",
  timeoutMs: 50,
  maximumAgeMs: 0,
  highAccuracy: true,
} as const;

function manager(
  overrides: Partial<TelegramLocationManager> & {
    fix?: TelegramLocationData | null | "never";
  } = {},
) {
  const calls = { init: 0, getLocation: 0 };
  const { fix = { latitude: 41.9, longitude: 12.5, horizontal_accuracy: 20 }, ...state } =
    overrides;
  const value: { -readonly [K in keyof TelegramLocationManager]: TelegramLocationManager[K] } = {
    isInited: false,
    isLocationAvailable: true,
    isAccessRequested: true,
    isAccessGranted: true,
    init(callback) {
      calls.init++;
      Object.assign(value, { isInited: true });
      callback?.();
    },
    getLocation(callback) {
      calls.getLocation++;
      if (fix !== "never") callback(fix);
    },
    ...state,
  };
  return { value, calls };
}

test("a Telegram fix flows through the shared session with its reported accuracy", async () => {
  const { value, calls } = manager();
  const session = createDeviceLocationSession(
    createTelegramDeviceLocation({ LocationManager: value }),
  );
  const result = await session.acquire(request);
  assert.equal(result.ok, true);
  if (result.ok) {
    assert.deepEqual(result.location.coordinates, { latitude: 41.9, longitude: 12.5 });
    assert.equal(result.location.accuracyMeters, 20);
  }
  assert.deepEqual(calls, { init: 1, getLocation: 1 });
  session.dispose();
});

test("a fix without reported accuracy is never given an invented accuracy", async () => {
  const { value } = manager({ fix: { latitude: 1, longitude: 2, horizontal_accuracy: null } });
  const session = createDeviceLocationSession(
    createTelegramDeviceLocation({ LocationManager: value }),
  );
  assert.deepEqual(await session.acquire(request), { ok: false, reason: "UNAVAILABLE" });
  session.dispose();
});

test("an initialization callback that arrives after the timeout does not start acquisition", async () => {
  let late: (() => void) | undefined;
  const { value, calls } = manager();
  value.init = (callback) => {
    late = callback;
  };
  const session = createDeviceLocationSession(
    createTelegramDeviceLocation({ LocationManager: value }),
  );
  assert.deepEqual(await session.acquire(request), { ok: false, reason: "TIMEOUT" });
  late?.();
  assert.equal(calls.getLocation, 0);
  session.dispose();
});

test("failures map to the shared reasons: refused, unavailable, no answer", async () => {
  const refused = createDeviceLocationSession(
    createTelegramDeviceLocation({
      LocationManager: manager({ fix: null, isAccessGranted: false }).value,
    }),
  );
  assert.deepEqual(await refused.acquire(request), { ok: false, reason: "PERMISSION_DENIED" });
  refused.dispose();

  const unavailable = createDeviceLocationSession(
    createTelegramDeviceLocation({
      LocationManager: manager({ isLocationAvailable: false }).value,
    }),
  );
  assert.deepEqual(await unavailable.acquire(request), { ok: false, reason: "UNAVAILABLE" });
  unavailable.dispose();

  const silent = createDeviceLocationSession(
    createTelegramDeviceLocation({ LocationManager: manager({ fix: "never" }).value }),
  );
  assert.deepEqual(await silent.acquire(request), { ok: false, reason: "TIMEOUT" });
  silent.dispose();
});

test("observing permission initializes the manager but never requests a position", () => {
  const { value, calls } = manager({ isAccessRequested: false, isAccessGranted: false });
  const updates: string[] = [];
  let handler: (() => void) | undefined;
  const host: TelegramLocationHost = {
    LocationManager: value,
    onEvent: (_type, listener) => (handler = listener),
    offEvent: () => (handler = undefined),
  };
  const stop = createTelegramDeviceLocation(host).observePermission((state) => updates.push(state));
  assert.deepEqual(updates, ["PROMPT"]);
  assert.equal(calls.getLocation, 0);
  Object.assign(value, { isAccessRequested: true, isAccessGranted: true });
  handler?.();
  assert.deepEqual(updates, ["PROMPT", "GRANTED"]);
  stop();
  assert.equal(handler, undefined);
});

test("Telegram is selected only inside a Telegram launch that provides LocationManager", () => {
  const { value } = manager();
  assert.equal(readTelegramLocationHost({}), null);
  assert.equal(
    readTelegramLocationHost({ Telegram: { WebApp: { initData: "", LocationManager: value } } }),
    null,
  );
  assert.equal(
    readTelegramLocationHost({ Telegram: { WebApp: { initData: "query_id=1" } } }),
    null,
  );
  const webApp = { initData: "query_id=1", LocationManager: value };
  assert.equal(readTelegramLocationHost({ Telegram: { WebApp: webApp } }), webApp);
});
