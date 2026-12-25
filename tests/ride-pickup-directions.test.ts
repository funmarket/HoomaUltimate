// Selected-driver directions to the owner's shared pickup: consent-gated by the existing Ride share
// read, stubbed here. Proves who may route, what is sent to the provider and how stale consent ends.
import assert from "node:assert/strict";
import test from "node:test";
import {
  RidePickupDirectionsService,
  type RideSharedPickupReader,
} from "../apps/api/src/modules/rides/trip/application/ride-pickup-directions.service.js";
import type { RoutingProvider } from "../apps/api/src/modules/routing/application/routing-provider.js";

type Pickup = { label: string; latitude: number; longitude: number; sharedAt: Date } | null;

const pickup = { label: "Gare", latitude: 36.8, longitude: 10.18, sharedAt: new Date(1000) };
const origin = { latitude: 37, longitude: 10 };
const payload = {
  distanceMeters: 1200,
  durationSeconds: 180,
  geometry: {
    type: "LineString",
    coordinates: [
      [10, 37],
      [10.18, 36.8],
    ],
  },
};
const signal = () => new AbortController().signal;
const provider = (calculate?: RoutingProvider["calculate"]): RoutingProvider => ({
  calculate: calculate ?? (async () => ({ ok: true, payload })),
});
function shares(state: { current: Pickup }, seen: unknown[] = []): RideSharedPickupReader {
  return {
    getSharedPickup: async (input) => {
      seen.push(input);
      return input.driverUserId === "selected" ? state.current : null;
    },
  };
}

test("only the selected driver with a live share has a pickup venue; everyone else gets not found", async () => {
  const seen: unknown[] = [];
  const service = new RidePickupDirectionsService(shares({ current: pickup }, seen), provider());
  assert.deepEqual(await service.getVenue("selected", "r1"), {
    coordinates: { latitude: 36.8, longitude: 10.18 },
    label: "Gare",
    address: "",
    routingAvailable: true,
  });
  await assert.rejects(service.getVenue("other-driver", "r1"), {
    code: "RIDE_REQUEST_RESPONSE_NOT_FOUND",
  });
  await assert.rejects(
    new RidePickupDirectionsService(shares({ current: null })).getVenue("selected", "r1"),
    {
      code: "RIDE_REQUEST_RESPONSE_NOT_FOUND",
    },
  );
  assert.deepEqual(seen[0], { rideRequestId: "r1", driverUserId: "selected" });
});

test("the route runs from the driver's own origin to the server-read pickup; no provider means no route", async () => {
  const sent: unknown[] = [];
  const service = new RidePickupDirectionsService(
    shares({ current: pickup }),
    provider(async (request) => {
      sent.push(request);
      return { ok: true, payload };
    }),
  );
  assert.equal((await service.getDrivingDirections("selected", "r1", origin, signal())).ok, true);
  assert.deepEqual(sent, [
    { profile: "DRIVING", points: [origin, { latitude: 36.8, longitude: 10.18 }] },
  ]);
  const none = new RidePickupDirectionsService(shares({ current: pickup }));
  assert.deepEqual(await none.getDrivingDirections("selected", "r1", origin, signal()), {
    ok: false,
    reason: "UNAVAILABLE",
  });
  await assert.rejects(none.getDrivingDirections("other-driver", "r1", origin, signal()), {
    code: "RIDE_REQUEST_RESPONSE_NOT_FOUND",
  });
});

test("a share revoked, a Request closed or a pickup changed during the route releases no route", async () => {
  const revoked = { current: pickup as Pickup };
  await assert.rejects(
    new RidePickupDirectionsService(
      shares(revoked),
      provider(async () => {
        revoked.current = null;
        return { ok: true, payload };
      }),
    ).getDrivingDirections("selected", "r1", origin, signal()),
    { code: "RIDE_REQUEST_RESPONSE_NOT_FOUND" },
  );
  const moved = { current: pickup as Pickup };
  assert.deepEqual(
    await new RidePickupDirectionsService(
      shares(moved),
      provider(async () => {
        moved.current = { ...pickup, latitude: 36.9 };
        return { ok: true, payload };
      }),
    ).getDrivingDirections("selected", "r1", origin, signal()),
    { ok: false, reason: "UNAVAILABLE" },
  );
  // Revoked then shared again with identical coordinates: a new grant instant, so the route is discarded.
  const renewed = { current: pickup as Pickup };
  assert.deepEqual(
    await new RidePickupDirectionsService(
      shares(renewed),
      provider(async () => {
        renewed.current = { ...pickup, sharedAt: new Date(2000) };
        return { ok: true, payload };
      }),
    ).getDrivingDirections("selected", "r1", origin, signal()),
    { ok: false, reason: "UNAVAILABLE" },
  );
  assert.deepEqual(
    await new RidePickupDirectionsService(
      shares({ current: pickup }),
      provider(async () => ({ ok: false, reason: "NO_ROUTE" })),
    ).getDrivingDirections("selected", "r1", origin, signal()),
    { ok: false, reason: "NO_ROUTE" },
  );
});

test("HTTP: an unauthorized caller gets the uniform 404 body, no-store; an authorized driver gets the route", async () => {
  const [{ default: express }, { createRidePickupDirectionsRouter }, { errorHandler }] =
    await Promise.all([
      import("express"),
      import("../apps/api/src/modules/rides/trip/http/ride-pickup-directions.routes.js"),
      import("../apps/api/src/http/errors/error-handler.js"),
    ]);
  const service = new RidePickupDirectionsService(shares({ current: pickup }), provider());
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as unknown as { auth: unknown }).auth = {
      userId: request.header("x-test-user") ?? "selected",
    };
    next();
  });
  app.use(createRidePickupDirectionsRouter(service));
  app.use(errorHandler);
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    const url = `http://127.0.0.1:${port}/requests/r1/shared-pickup/directions`;
    const post = (user: string) =>
      fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-test-user": user },
        body: JSON.stringify({ origin }),
      });

    const denied = await post("owner-or-other");
    assert.equal(denied.status, 404);
    assert.equal(denied.headers.get("cache-control"), "private, no-store");
    assert.equal(
      ((await denied.json()) as { error?: { code?: string } }).error?.code,
      "RIDE_REQUEST_RESPONSE_NOT_FOUND",
    );
    const deniedVenue = await fetch(url, { headers: { "x-test-user": "owner-or-other" } });
    assert.equal(deniedVenue.status, 404);

    const allowed = await post("selected");
    assert.equal(allowed.headers.get("cache-control"), "private, no-store");
    assert.equal(((await allowed.json()) as { ok: boolean }).ok, true);
  } finally {
    server.close();
  }
});
