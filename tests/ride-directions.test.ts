// Ride-owned directions to a Ride's public destination: the service with stubbed Ride reads and a
// fixture routing provider. No hosted routing is involved; nothing is estimated without a provider.
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { RideError } from "../apps/api/src/modules/rides/shared/domain/ride-error.js";
import {
  RideDirectionsService,
  type RideDestinationReader,
} from "../apps/api/src/modules/rides/trip/application/ride-directions.service.js";
import {
  createRideDirectionsMemberRouter,
  createRideDirectionsPublicRouter,
} from "../apps/api/src/modules/rides/trip/http/ride-directions.routes.js";
import type { RoutingProvider } from "../apps/api/src/modules/routing/application/routing-provider.js";

type Destination = { label: string; latitude: number; longitude: number } | null;

function reader(state: { offer: Destination; request: Destination }): RideDestinationReader {
  return {
    getPublicOfferMapLocation: async (id) => {
      if (id === "missing") throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
      return state.offer;
    },
    getPublicRequest: async () => ({ destinationLocation: state.request }),
  };
}

const stadium = { label: "Stade Olympique", latitude: 36.8, longitude: 10.18 };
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
const provider = (calculate?: RoutingProvider["calculate"]): RoutingProvider => ({
  calculate: calculate ?? (async () => ({ ok: true, payload })),
});
const signal = () => new AbortController().signal;

test("the venue is the Ride's public destination; without a provider nothing is estimated", async () => {
  const service = new RideDirectionsService(reader({ offer: stadium, request: stadium }));
  assert.deepEqual(await service.getVenue({ kind: "offer", id: "o1" }), {
    coordinates: { latitude: 36.8, longitude: 10.18 },
    label: "Stade Olympique",
    address: "",
    routingAvailable: false,
  });
  assert.deepEqual(
    await service.getDrivingDirections({ kind: "request", id: "r1" }, origin, signal()),
    {
      ok: false,
      reason: "UNAVAILABLE",
    },
  );
});

test("a Ride without a public destination has no venue and no route; an unknown Ride is not found", async () => {
  const none = new RideDirectionsService(reader({ offer: null, request: null }), provider());
  assert.equal(await none.getVenue({ kind: "offer", id: "o1" }), null);
  assert.deepEqual(
    await none.getDrivingDirections({ kind: "request", id: "r1" }, origin, signal()),
    {
      ok: false,
      reason: "UNAVAILABLE",
    },
  );
  await assert.rejects(none.getVenue({ kind: "offer", id: "missing" }), {
    code: "RIDE_OFFER_NOT_FOUND",
  });
});

test("a route runs from the caller's own origin to the public destination only", async () => {
  const seen: unknown[] = [];
  const service = new RideDirectionsService(
    reader({ offer: stadium, request: stadium }),
    provider(async (request) => {
      seen.push(request);
      return { ok: true, payload };
    }),
  );
  const result = await service.getDrivingDirections({ kind: "offer", id: "o1" }, origin, signal());
  assert.equal(result.ok, true);
  assert.deepEqual(seen, [
    {
      profile: "DRIVING",
      points: [origin, { latitude: 36.8, longitude: 10.18 }],
    },
  ]);
});

test("provider failures stay typed and a destination that changed during the route is discarded", async () => {
  const state = { offer: stadium as Destination, request: stadium as Destination };
  const failing = new RideDirectionsService(
    reader(state),
    provider(async () => ({ ok: false, reason: "NO_ROUTE" })),
  );
  assert.deepEqual(
    await failing.getDrivingDirections({ kind: "offer", id: "o1" }, origin, signal()),
    {
      ok: false,
      reason: "NO_ROUTE",
    },
  );
  const moving = new RideDirectionsService(
    reader(state),
    provider(async () => {
      state.offer = { ...stadium, latitude: 36.9 };
      return { ok: true, payload };
    }),
  );
  assert.deepEqual(
    await moving.getDrivingDirections({ kind: "offer", id: "o1" }, origin, signal()),
    {
      ok: false,
      reason: "UNAVAILABLE",
    },
  );
});

async function withServer(
  service: RideDirectionsService,
  run: (base: string) => Promise<void>,
): Promise<void> {
  const app = express();
  app.use(express.json());
  app.use("/public", createRideDirectionsPublicRouter(service));
  app.use("/member", createRideDirectionsMemberRouter(service));
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    await run(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}

test("routes: the public venue and the member route are uncached; a malformed origin is rejected", async () => {
  const service = new RideDirectionsService(
    reader({ offer: stadium, request: stadium }),
    provider(),
  );
  await withServer(service, async (base) => {
    const venue = await fetch(`${base}/public/requests/r1/directions-venue`);
    assert.equal(venue.headers.get("cache-control"), "no-store");
    assert.equal(((await venue.json()) as { label: string }).label, "Stade Olympique");

    const route = await fetch(`${base}/member/offers/o1/driving-directions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origin }),
    });
    assert.equal(route.headers.get("cache-control"), "private, no-store");
    assert.equal(((await route.json()) as { ok: boolean }).ok, true);

    const bad = await fetch(`${base}/member/offers/o1/driving-directions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origin: { latitude: 99, longitude: 0 } }),
    });
    assert.ok(bad.status >= 400);
  });
});
