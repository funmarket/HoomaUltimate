import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { calculateDrivingRoute } from "../apps/api/src/modules/routing/application/calculate-driving-route.js";
import {
  MAX_ROUTE_VERTICES,
  normalizeRoute,
} from "../apps/api/src/modules/routing/application/route-normalization.js";
import { MAX_ROUTE_POINTS } from "../apps/api/src/modules/routing/application/routing-request.js";
import type {
  DrivingRouteRequest,
  RoutingProvider,
  RoutingProviderResult,
} from "../apps/api/src/modules/routing/application/routing-provider.js";

const trip = {
  profile: "DRIVING",
  points: [
    { latitude: 36.8065123456789, longitude: 10.1815 },
    { latitude: 36.834, longitude: 10.219 },
    { latitude: 36.82, longitude: 10.244 },
    { latitude: 36.86, longitude: 10.27 },
  ],
} satisfies DrivingRouteRequest;

const routeFixture = {
  distanceMeters: 14_824.5,
  durationSeconds: 1_218.25,
  geometry: {
    type: "LineString",
    coordinates: [
      [10.1815, 36.8065123456789],
      [10.2, 36.81],
      [10.219, 36.834],
      [10.244, 36.82],
      [10.27, 36.86],
    ],
  },
};

function fixedProvider(result: RoutingProviderResult): RoutingProvider {
  return { calculate: async () => result };
}

test("forwards driving waypoints in order and preserves provider metrics and road vertices", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 123_456 });
  const abort = new AbortController();
  const provider: RoutingProvider = {
    async calculate(request, signal) {
      assert.deepEqual(request, trip);
      assert.notEqual(request.points, trip.points);
      assert.notEqual(signal, abort.signal);
      return { ok: true, payload: routeFixture };
    },
  };

  assert.deepEqual(
    await calculateDrivingRoute(provider, trip, { timeoutMs: 500, signal: abort.signal }),
    {
      ok: true,
      route: { ...routeFixture, calculatedAt: 123_456 },
    },
  );
  assert.equal(getEventListeners(abort.signal, "abort").length, 0);
});

test("rejects unsupported modes, incomplete points, oversized requests and invalid timeouts before provider work", async () => {
  const provider: RoutingProvider = {
    calculate: async () => assert.fail("invalid requests must never reach the provider"),
  };
  const invalidTrips = [
    null,
    { ...trip, profile: "WALKING" },
    { ...trip, profile: "CYCLING" },
    { ...trip, profile: "driving" },
    { ...trip, points: [trip.points[0]] },
    { ...trip, points: Array(MAX_ROUTE_POINTS + 1).fill(trip.points[0]) },
    { ...trip, points: new Array(2) },
    { ...trip, points: [trip.points[0], { latitude: 0 }] },
    { ...trip, points: [trip.points[0], { latitude: 0, longitude: -181 }] },
    { ...trip, points: [trip.points[0], { latitude: 0, longitude: Infinity }] },
  ];
  for (const request of invalidTrips) {
    assert.deepEqual(await calculateDrivingRoute(provider, request, { timeoutMs: 500 }), {
      ok: false,
      reason: "INVALID_REQUEST",
    });
  }
  for (const timeoutMs of [0, -1, NaN, Infinity, 1.5, 30_001]) {
    assert.deepEqual(await calculateDrivingRoute(provider, trip, { timeoutMs }), {
      ok: false,
      reason: "INVALID_REQUEST",
    });
  }
});

test("accepts the request bound and zero coordinates without reordering or removing points", async () => {
  const points = Array.from({ length: MAX_ROUTE_POINTS }, (_, index) => ({
    latitude: 0,
    longitude: index,
  }));
  const provider: RoutingProvider = {
    async calculate(request) {
      assert.deepEqual(request.points, points);
      return { ok: false, reason: "NO_ROUTE" };
    },
  };
  assert.deepEqual(
    await calculateDrivingRoute(provider, { profile: "DRIVING", points }, { timeoutMs: 500 }),
    {
      ok: false,
      reason: "NO_ROUTE",
    },
  );
});

test("normalization keeps longitude first, coordinate precision and valid zero metrics", () => {
  const geometry = {
    type: "LineString",
    coordinates: [
      [180, 0],
      [180, 0],
    ],
  };
  assert.deepEqual(normalizeRoute({ distanceMeters: 0, durationSeconds: 0, geometry }, 10), {
    distanceMeters: 0,
    durationSeconds: 0,
    geometry,
    calculatedAt: 10,
  });
  const normalized = normalizeRoute(
    {
      ...routeFixture,
      extraProviderDetail: "discard",
      calculatedAt: 99,
    },
    10,
  );
  assert.deepEqual(normalized, { ...routeFixture, calculatedAt: 10 });
  assert.notEqual(normalized?.geometry.coordinates, routeFixture.geometry.coordinates);
});

test("normalization rejects missing, negative and non-finite provider metrics", () => {
  for (const metric of ["distanceMeters", "durationSeconds"]) {
    for (const value of [undefined, null, "12", -1, NaN, Infinity, -Infinity]) {
      assert.equal(normalizeRoute({ ...routeFixture, [metric]: value }, 10), null);
    }
  }
});

test("normalization rejects malformed, reversed, out-of-bounds and oversized geometry", () => {
  const invalidCoordinates = [
    [],
    [[10, 36]],
    [10, 36],
    [
      [10, 36],
      [36, 120],
    ],
    [
      [10, 36],
      [181, 36],
    ],
    [
      [10, 36],
      [10, NaN],
    ],
    [
      [10, 36],
      ["10", 36],
    ],
    [[10, 36], [10]],
    [
      [10, 36],
      [10, 36, 2],
    ],
    [[10, 36], { latitude: 36, longitude: 10 }],
    new Array(2),
    Array(MAX_ROUTE_VERTICES + 1).fill([10, 36]),
  ];
  assert.equal(normalizeRoute(null, 10), null);
  assert.equal(normalizeRoute({ ...routeFixture, geometry: null }, 10), null);
  assert.equal(
    normalizeRoute(
      { ...routeFixture, geometry: { ...routeFixture.geometry, type: "MultiLineString" } },
      10,
    ),
    null,
  );
  for (const coordinates of invalidCoordinates) {
    assert.equal(
      normalizeRoute({ ...routeFixture, geometry: { type: "LineString", coordinates } }, 10),
      null,
    );
  }
});

test("propagates typed provider failures and rejects invalid responses without a fallback route", async () => {
  for (const reason of [
    "NO_ROUTE",
    "UNAVAILABLE",
    "RATE_LIMITED",
    "TIMEOUT",
    "INVALID_RESPONSE",
  ] as const) {
    const failure = { ok: false, reason } as const;
    assert.deepEqual(
      await calculateDrivingRoute(fixedProvider(failure), trip, { timeoutMs: 500 }),
      failure,
    );
  }
  const invalid = fixedProvider({ ok: true, payload: { distanceMeters: 100 } });
  assert.deepEqual(await calculateDrivingRoute(invalid, trip, { timeoutMs: 500 }), {
    ok: false,
    reason: "INVALID_RESPONSE",
  });
  const throws = {
    calculate: () => {
      throw new Error("private provider payload");
    },
  };
  assert.deepEqual(await calculateDrivingRoute(throws, trip, { timeoutMs: 500 }), {
    ok: false,
    reason: "UNAVAILABLE",
  });
});

test("provider failures cannot pass private coordinates through a malformed result", async () => {
  const privateReason = "Failed routing for 36.8065123456789,10.1815";
  const malformedResults: unknown[] = [
    { ok: false, reason: privateReason },
    { ok: false, reason: trip.points[0] },
    { reason: "NO_ROUTE" },
    null,
  ];
  for (const result of malformedResults) {
    const provider = fixedProvider(result as RoutingProviderResult);
    assert.deepEqual(await calculateDrivingRoute(provider, trip, { timeoutMs: 500 }), {
      ok: false,
      reason: "INVALID_RESPONSE",
    });
  }
});

test("valid pre-aborted requests do not call the provider and in-flight cancellation aborts provider work", async () => {
  const preAborted = new AbortController();
  preAborted.abort();
  const neverCalled: RoutingProvider = { calculate: async () => assert.fail("already cancelled") };
  assert.deepEqual(
    await calculateDrivingRoute(neverCalled, trip, { timeoutMs: 500, signal: preAborted.signal }),
    {
      ok: false,
      reason: "CANCELLED",
    },
  );

  const abort = new AbortController();
  let providerSignal: AbortSignal | undefined;
  let complete!: (result: RoutingProviderResult) => void;
  const request = calculateDrivingRoute(
    {
      calculate(_request, signal) {
        providerSignal = signal;
        return new Promise((resolve) => (complete = resolve));
      },
    },
    trip,
    { timeoutMs: 500, signal: abort.signal },
  );
  abort.abort();
  assert.deepEqual(await request, { ok: false, reason: "CANCELLED" });
  assert.equal(providerSignal?.aborted, true);
  assert.equal(getEventListeners(abort.signal, "abort").length, 0);
  complete({ ok: true, payload: routeFixture });
});

test("the deadline settles an unresponsive provider as TIMEOUT and removes the caller's listener", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const abort = new AbortController();
  let providerSignal: AbortSignal | undefined;
  let fail!: (error: Error) => void;
  const request = calculateDrivingRoute(
    {
      calculate(_request, signal) {
        providerSignal = signal;
        return new Promise((_resolve, reject) => (fail = reject));
      },
    },
    trip,
    { timeoutMs: 20, signal: abort.signal },
  );
  t.mock.timers.tick(20);
  assert.deepEqual(await request, { ok: false, reason: "TIMEOUT" });
  assert.equal(providerSignal?.aborted, true);
  assert.equal(getEventListeners(abort.signal, "abort").length, 0);
  fail(new Error("late transport failure"));
});
