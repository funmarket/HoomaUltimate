import assert from "node:assert/strict";
import { once } from "node:events";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import type { DrivingRouteRequest } from "../apps/api/src/modules/routing/application/routing-provider.js";
import { createOsrmGateway } from "../apps/api/src/modules/routing/infrastructure/osrm/gateway.js";
import { createOsrmGatewayClient } from "../apps/api/src/modules/routing/infrastructure/osrm/osrm-gateway-client.js";
import {
  readSelection,
  sealGraph,
  selectGraph,
} from "../apps/api/src/modules/routing/infrastructure/osrm/graph-artifacts.js";
import { createOsrmProvider } from "../apps/api/src/modules/routing/infrastructure/osrm/osrm-provider.js";
import { servingFiles } from "../apps/api/src/modules/routing/infrastructure/osrm/pins.js";

const input = {
  profile: "DRIVING",
  points: [
    { longitude: 10.1478282, latitude: 36.802026 },
    { longitude: 10.1817986, latitude: 36.801245 },
  ],
} satisfies DrivingRouteRequest;
const coordinates = input.points.map(({ longitude, latitude }) => [longitude, latitude]);
const raw = {
  code: "Ok",
  waypoints: coordinates.map((location) => ({ location, distance: 0 })),
  routes: [
    { geometry: { type: "LineString", coordinates }, distance: 5300, duration: 410, legs: [{}] },
  ],
};

test("OSRM transport is loopback only and preserves order, caps snaps and strips extra fields", async () => {
  const provider = createOsrmProvider(18890, async (url, options) => {
    const target = new URL(String(url));
    assert.equal(target.origin, "http://127.0.0.1:18890");
    assert.match(
      target.pathname,
      /^\/route\/v1\/driving\/10\.1478282,36\.8020260;10\.1817986,36\.8012450$/,
    );
    assert.equal(target.searchParams.get("radiuses"), "100;100");
    assert.equal(target.searchParams.get("exclude"), "ferry");
    assert.equal(options?.redirect, "error");
    return Response.json(raw);
  });
  const result = await provider.calculate(input, new AbortController().signal);
  assert.deepEqual(result, {
    ok: true,
    payload: { geometry: raw.routes[0]!.geometry, distanceMeters: 5300, durationSeconds: 410 },
  });
  for (const response of [
    { ...raw, waypoints: raw.waypoints.toReversed() },
    { ...raw, waypoints: [{ ...raw.waypoints[0], distance: 101 }, raw.waypoints[1]] },
    { ...raw, routes: [{ ...raw.routes[0], legs: [] }] },
    { code: "sensitive upstream diagnostic 10.1478282,36.802026" },
  ]) {
    const invalid = createOsrmProvider(18890, async () => Response.json(response));
    assert.deepEqual(await invalid.calculate(input, new AbortController().signal), {
      ok: false,
      reason: "INVALID_RESPONSE",
    });
  }
});

test("private gateway denies unauthenticated and wrong-mode calls before routing", async () => {
  let calls = 0;
  let ready = true;
  const token = "local_test_credential_for_public_fixtures";
  const server = createOsrmGateway(
    {
      async calculate() {
        calls++;
        return { ok: false, reason: "NO_ROUTE" };
      },
    },
    () => ready,
    token,
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const base = `http://127.0.0.1:${address.port}`;
  const headers = { authorization: `Bearer ${token}`, "content-type": "application/json" };
  try {
    const unauthorized = await fetch(base + "/route", {
      method: "POST",
      body: JSON.stringify(input),
      headers: { ...headers, authorization: "Bearer wrong" },
    });
    assert.equal(unauthorized.status, 401);
    assert.equal(await unauthorized.text(), '{"ok":false,"reason":"UNAUTHORIZED"}');
    const readyResponse = await fetch(base + "/ready", { headers });
    assert.equal(readyResponse.headers.get("cache-control"), "no-store");
    assert.equal(readyResponse.status, 200);
    for (const profile of ["WALKING", "CYCLING"]) {
      const response = await fetch(base + "/route", {
        method: "POST",
        headers,
        body: JSON.stringify({ ...input, profile }),
      });
      assert.equal(response.status, 400);
      assert.deepEqual(await response.json(), { ok: false, reason: "INVALID_REQUEST" });
    }
    const withQuery = await fetch(base + "/route?point=10.1478282,36.802026", {
      method: "POST",
      headers,
    });
    assert.equal(withQuery.status, 404);
    assert.deepEqual(await withQuery.json(), { ok: false, reason: "NOT_FOUND" });
    const oversized = await fetch(base + "/route", {
      method: "POST",
      headers,
      body: " ".repeat(9000),
    });
    assert.equal(oversized.status, 400);
    assert.equal(calls, 0);
    const route = await fetch(base + "/route", {
      method: "POST",
      headers,
      body: JSON.stringify(input),
    });
    assert.deepEqual(await route.json(), { ok: false, reason: "NO_ROUTE" });
    assert.equal(calls, 1);
    ready = false;
    assert.equal((await fetch(base + "/ready", { headers })).status, 503);
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("local API client authenticates to GM52 and translates real route and no-route responses", async () => {
  const token = "local_test_credential_for_public_fixtures";
  let available = true;
  let received: unknown;
  const server = createOsrmGateway(
    {
      async calculate(request) {
        received = request;
        return available
          ? {
              ok: true,
              payload: {
                geometry: { type: "LineString", coordinates },
                distanceMeters: 5300,
                durationSeconds: 410,
              },
            }
          : { ok: false, reason: "NO_ROUTE" };
      },
    },
    () => true,
    token,
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const client = createOsrmGatewayClient(`http://127.0.0.1:${address.port}`, token);
  try {
    const route = await client.calculate(input, new AbortController().signal);
    assert.deepEqual(received, input);
    assert.equal(route.ok, true);
    if (!route.ok) assert.fail("expected gateway route");
    const translated = route.payload as {
      geometry: unknown;
      distanceMeters: number;
      durationSeconds: number;
      calculatedAt: number;
    };
    assert.deepEqual(
      {
        geometry: translated.geometry,
        distanceMeters: translated.distanceMeters,
        durationSeconds: translated.durationSeconds,
      },
      {
        geometry: { type: "LineString", coordinates },
        distanceMeters: 5300,
        durationSeconds: 410,
      },
    );
    assert.ok(Number.isSafeInteger(translated.calculatedAt));

    const unauthorized = createOsrmGatewayClient(
      `http://127.0.0.1:${address.port}`,
      "wrong_test_credential_for_public_fixtures",
    );
    assert.deepEqual(await unauthorized.calculate(input, new AbortController().signal), {
      ok: false,
      reason: "UNAVAILABLE",
    });

    available = false;
    assert.deepEqual(await client.calculate(input, new AbortController().signal), {
      ok: false,
      reason: "NO_ROUTE",
    });
  } finally {
    server.close();
    server.closeAllConnections();
  }
});

test("a release pointer switches or rolls back only after its candidate is sealed and probed", async () => {
  const volume = await mkdtemp(join(tmpdir(), "gm52-test-"));
  async function release(id: string) {
    const path = join(volume, "releases", id);
    await mkdir(path, { recursive: true });
    for (const file of servingFiles) await writeFile(join(path, file), id);
    await sealGraph(path, id);
  }
  const probe = async (path: string) => assert.match(path, /tunisia\.osrm$/);
  try {
    await release("first");
    await release("second");
    await release("partial");
    await rm(join(volume, "releases", "partial", servingFiles[0]!));
    await selectGraph(volume, "first", probe);
    await assert.rejects(selectGraph(volume, "partial", async () => assert.fail("unsealed graph")));
    await assert.rejects(
      selectGraph(volume, "second", async () => {
        throw Error("failed probe");
      }),
    );
    assert.deepEqual(await readSelection(volume), { active: "first", previous: null });
    await selectGraph(volume, "second", probe);
    assert.deepEqual(await readSelection(volume), { active: "second", previous: "first" });
    await selectGraph(volume, "rollback", probe);
    assert.deepEqual(await readSelection(volume), { active: "first", previous: "second" });
    await writeFile(join(volume, "releases", "second", servingFiles[0]!), "tampered");
    await assert.rejects(selectGraph(volume, "rollback", async () => assert.fail("corrupt graph")));
    assert.deepEqual(await readSelection(volume), { active: "first", previous: "second" });
  } finally {
    await rm(volume, { recursive: true, force: true });
  }
});
