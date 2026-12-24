// Unit/route-level behavior with a stubbed ApprovedPitchReader and routing provider.
// Real PostgreSQL and production HTTP wiring are covered by
// tests/pitch-directions.http.integration.test.ts.
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { AppError } from "../apps/api/src/http/errors/app-error.js";
import { PitchDirectionsService } from "../apps/api/src/modules/pitch/application/pitch-directions.service.js";
import {
  createVenueDirectionsMemberRouter,
  createVenueDirectionsPublicRouter,
} from "../apps/api/src/modules/routing/http/venue-directions.routes.js";
import type { RoutingProvider } from "../apps/api/src/modules/routing/application/routing-provider.js";

type Place = { name: string; address: string; latitude: number | null; longitude: number | null };

function reader(state: { place: Place | null }) {
  return {
    getApproved: async () => {
      if (!state.place) throw new AppError(404, "PITCH_NOT_FOUND", "Approved Pitch not found");
      return { place: state.place } as never;
    },
  };
}

const venue: Place = { name: "Camp Nou", address: "1 Rue Habib", latitude: 36.8, longitude: 10.18 };
const origin = { latitude: 37, longitude: 10 };
const route = {
  ok: true as const,
  payload: {
    distanceMeters: 1200,
    durationSeconds: 180,
    geometry: {
      type: "LineString",
      coordinates: [
        [10, 37],
        [10.18, 36.8],
      ],
    },
  },
};

test("the venue is the approved Pitch's saved location; routing is unavailable without a provider", async () => {
  const service = new PitchDirectionsService(reader({ place: venue }));
  assert.deepEqual(await service.getVenue("p1"), {
    coordinates: { latitude: 36.8, longitude: 10.18 },
    label: "Camp Nou",
    address: "1 Rue Habib",
    routingAvailable: false,
  });
  // No provider: never a fabricated distance, duration or ETA.
  assert.deepEqual(await service.getDrivingDirections("p1", origin, new AbortController().signal), {
    ok: false,
    reason: "UNAVAILABLE",
  });
});

test("zero coordinates are a valid venue; missing coordinates give no venue; unapproved is 404", async () => {
  const zero = new PitchDirectionsService(
    reader({ place: { ...venue, latitude: 0, longitude: 0 } }),
  );
  assert.deepEqual((await zero.getVenue("p1"))?.coordinates, { latitude: 0, longitude: 0 });
  const none = new PitchDirectionsService(
    reader({ place: { ...venue, latitude: null, longitude: null } }),
  );
  assert.equal(await none.getVenue("p1"), null);
  const missing = new PitchDirectionsService(reader({ place: null }));
  await assert.rejects(missing.getVenue("p1"), { code: "PITCH_NOT_FOUND" });
});

test("with a provider the route is the provider's genuine result for origin then venue", async () => {
  const calls: unknown[] = [];
  const provider: RoutingProvider = {
    calculate: async (request) => {
      calls.push(request);
      return route;
    },
  };
  const service = new PitchDirectionsService(reader({ place: venue }), provider);
  assert.equal((await service.getVenue("p1"))?.routingAvailable, true);
  const result = await service.getDrivingDirections("p1", origin, new AbortController().signal);
  assert.deepEqual(calls[0], {
    profile: "DRIVING",
    points: [origin, { latitude: 36.8, longitude: 10.18 }],
  });
  assert.ok(result.ok);
  assert.equal(result.route.distanceMeters, 1200);
  assert.equal(result.route.durationSeconds, 180);
});

test("provider failures map to NO_ROUTE or UNAVAILABLE, never an invented route", async () => {
  for (const [reason, expected] of [
    ["NO_ROUTE", "NO_ROUTE"],
    ["TIMEOUT", "UNAVAILABLE"],
    ["RATE_LIMITED", "UNAVAILABLE"],
  ] as const) {
    const service = new PitchDirectionsService(reader({ place: venue }), {
      calculate: async () => ({ ok: false, reason }),
    });
    assert.deepEqual(
      await service.getDrivingDirections("p1", origin, new AbortController().signal),
      {
        ok: false,
        reason: expected,
      },
    );
  }
});

test("a route does not survive the venue moving, losing approval, or the request ending", async () => {
  const state: { place: Place | null } = { place: venue };
  const move = new PitchDirectionsService(reader(state), {
    calculate: async () => {
      state.place = { ...venue, latitude: 36.9 };
      return route;
    },
  });
  assert.deepEqual(await move.getDrivingDirections("p1", origin, new AbortController().signal), {
    ok: false,
    reason: "UNAVAILABLE",
  });

  state.place = venue;
  const revoke = new PitchDirectionsService(reader(state), {
    calculate: async () => {
      state.place = null;
      return route;
    },
  });
  assert.deepEqual(await revoke.getDrivingDirections("p1", origin, new AbortController().signal), {
    ok: false,
    reason: "UNAVAILABLE",
  });

  state.place = venue;
  const controller = new AbortController();
  const ended = new PitchDirectionsService(reader(state), {
    calculate: async () => {
      controller.abort();
      return route;
    },
  });
  assert.equal((await ended.getDrivingDirections("p1", origin, controller.signal)).ok, false);
});

async function withRoutes(service: PitchDirectionsService, run: (base: string) => Promise<void>) {
  const app = express();
  app.use(express.json());
  app.use("/public", createVenueDirectionsPublicRouter(service, "placeId"));
  app.use("/member", createVenueDirectionsMemberRouter(service, "placeId"));
  app.use(
    (
      error: unknown,
      _request: express.Request,
      response: express.Response,
      // eslint-disable-next-line @typescript-eslint/no-unused-vars -- Express error handlers need four arguments
      _next: express.NextFunction,
    ) => {
      const status =
        error instanceof AppError
          ? error.statusCode
          : error && typeof error === "object" && "issues" in error
            ? 400
            : 500;
      response.status(status).json({ error: String(error) });
    },
  );
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    await run(`http://127.0.0.1:${port}`);
  } finally {
    server.close();
  }
}

test("public venue and member routing routes validate input and never cache an origin", async () => {
  const service = new PitchDirectionsService(reader({ place: venue }), {
    calculate: async () => route,
  });
  await withRoutes(service, async (base) => {
    const venueResponse = await fetch(`${base}/public/p1/directions-venue`);
    assert.equal(venueResponse.status, 200);
    assert.equal(((await venueResponse.json()) as { label: string }).label, "Camp Nou");

    const ok = await fetch(`${base}/member/p1/driving-directions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origin }),
    });
    assert.equal(ok.status, 200);
    assert.equal(ok.headers.get("cache-control"), "private, no-store");
    assert.equal(((await ok.json()) as { ok: boolean }).ok, true);

    for (const body of [{}, { origin: { latitude: 99, longitude: 0 } }, { origin, extra: 1 }]) {
      const bad = await fetch(`${base}/member/p1/driving-directions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(bad.status, 400);
    }
  });
});

test("an unapproved Pitch has no public venue and no route", async () => {
  const service = new PitchDirectionsService(reader({ place: null }), {
    calculate: async () => route,
  });
  await withRoutes(service, async (base) => {
    assert.equal((await fetch(`${base}/public/p1/directions-venue`)).status, 404);
    const result = await fetch(`${base}/member/p1/driving-directions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origin }),
    });
    assert.equal(result.status, 404);
  });
});
