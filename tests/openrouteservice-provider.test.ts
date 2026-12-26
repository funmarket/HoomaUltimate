import assert from "node:assert/strict";
import test from "node:test";
import { calculateDrivingRoute } from "../apps/api/src/modules/routing/application/calculate-driving-route.js";
import { createOpenRouteServiceProvider } from "../apps/api/src/modules/routing/infrastructure/openrouteservice/openrouteservice-provider.js";

const points = [
  { latitude: 36.8, longitude: 10.18 },
  { latitude: 36.81, longitude: 10.19 },
];
const geometry = {
  type: "LineString",
  coordinates: [
    [10.18, 36.8],
    [10.19, 36.81],
  ],
};
const found = {
  features: [{ geometry, properties: { summary: { distance: 1500, duration: 240 } } }],
};

function route(status: number, body: unknown, calls: [string, RequestInit][] = []) {
  const provider = createOpenRouteServiceProvider("test-key-0123456789", (async (
    url: string,
    init: RequestInit,
  ) => {
    calls.push([url, init]);
    return new Response(JSON.stringify(body), { status });
  }) as typeof fetch);
  return calculateDrivingRoute(provider, { profile: "DRIVING", points }, { timeoutMs: 1000 });
}

test("asks openrouteservice for a driving route in longitude, latitude order", async () => {
  const calls: [string, RequestInit][] = [];
  const result = await route(200, found, calls);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.route.distanceMeters, 1500);
  assert.equal(result.route.durationSeconds, 240);
  assert.deepEqual(result.route.geometry, geometry);
  const [url, init] = calls[0]!;
  assert.equal(url, "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson");
  assert.equal(new Headers(init.headers).get("authorization"), "test-key-0123456789");
  assert.deepEqual(JSON.parse(String(init.body)).coordinates, [
    [10.18, 36.8],
    [10.19, 36.81],
  ]);
});

test("lets a town or neighbourhood point reach its nearest road", async () => {
  const calls: [string, RequestInit][] = [];
  await route(200, found, calls);
  // -1 is the largest snapping radius the service allows.
  assert.deepEqual(JSON.parse(String(calls[0]![1].body)).radiuses, [-1, -1]);
});

test("logs the status and error number of a refusal, and nothing else", async (t) => {
  const warn = t.mock.method(console, "warn", () => {});
  await route(404, { error: { code: 2010, message: "point 36.8,10.18" } });
  assert.deepEqual(warn.mock.calls[0]!.arguments, [
    "openrouteservice directions answered 404, code 2010",
  ]);
});

test("reports limits, missing roads and provider faults as the shared routing failures", async () => {
  const cases = [
    [429, {}, "RATE_LIMITED"],
    [403, {}, "RATE_LIMITED"],
    [404, { error: { code: 2010 } }, "NO_ROUTE"],
    [404, { error: { code: 2009 } }, "NO_ROUTE"],
    [401, { error: "Access to this API has been disallowed" }, "UNAVAILABLE"],
    [500, {}, "UNAVAILABLE"],
    [200, { features: [] }, "INVALID_RESPONSE"],
  ] as const;
  for (const [status, body, reason] of cases) {
    assert.deepEqual(await route(status, body), { ok: false, reason }, `${status}`);
  }
});
