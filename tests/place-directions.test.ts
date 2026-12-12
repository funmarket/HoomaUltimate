// Places-owned directions: the venue is the approved Place's own location and the route is the
// shared venue-directions flow (also exercised through Pitch in pitch-directions.test.ts).
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { AppError } from "../apps/api/src/http/errors/app-error.js";
import { PlaceDirectionsService } from "../apps/api/src/modules/places/application/place-directions.service.js";
import {
  createVenueDirectionsMemberRouter,
  createVenueDirectionsPublicRouter,
} from "../apps/api/src/modules/routing/http/venue-directions.routes.js";

type Place = { name: string; address: string; latitude: number | null; longitude: number | null };

function places(state: { place: Place | null }) {
  return {
    getPublic: async () => {
      if (!state.place) throw new AppError(404, "PLACE_NOT_FOUND", "Approved Place not found");
      return state.place as never;
    },
  };
}

const place: Place = {
  name: "Stade Olympique",
  address: "Rades",
  latitude: 36.77,
  longitude: 10.27,
};
const origin = { latitude: 36.8, longitude: 10.18 };
const route = {
  ok: true as const,
  payload: {
    distanceMeters: 9000,
    durationSeconds: 900,
    geometry: {
      type: "LineString",
      coordinates: [
        [10.18, 36.8],
        [10.27, 36.77],
      ],
    },
  },
};

test("the venue is the approved Place location; zero is valid, missing is null, unapproved is 404", async () => {
  const service = new PlaceDirectionsService(places({ place }));
  assert.deepEqual(await service.getVenue("p1"), {
    coordinates: { latitude: 36.77, longitude: 10.27 },
    label: "Stade Olympique",
    address: "Rades",
    routingAvailable: false,
  });
  const zero = new PlaceDirectionsService(
    places({ place: { ...place, latitude: 0, longitude: 0 } }),
  );
  assert.deepEqual((await zero.getVenue("p1"))?.coordinates, { latitude: 0, longitude: 0 });
  const none = new PlaceDirectionsService(
    places({ place: { ...place, latitude: null, longitude: null } }),
  );
  assert.equal(await none.getVenue("p1"), null);
  await assert.rejects(new PlaceDirectionsService(places({ place: null })).getVenue("p1"), {
    code: "PLACE_NOT_FOUND",
  });
});

test("routing is the provider's genuine origin-to-venue route, unavailable without one, and dropped if the Place moves", async () => {
  assert.deepEqual(
    await new PlaceDirectionsService(places({ place })).getDrivingDirections(
      "p1",
      origin,
      new AbortController().signal,
    ),
    { ok: false, reason: "UNAVAILABLE" },
  );

  const calls: unknown[] = [];
  const ok = new PlaceDirectionsService(places({ place }), {
    calculate: async (request) => {
      calls.push(request);
      return route;
    },
  });
  const result = await ok.getDrivingDirections("p1", origin, new AbortController().signal);
  assert.ok(result.ok);
  assert.equal(result.route.durationSeconds, 900);
  assert.deepEqual(calls[0], {
    profile: "DRIVING",
    points: [origin, { latitude: 36.77, longitude: 10.27 }],
  });

  const state: { place: Place | null } = { place };
  const moved = new PlaceDirectionsService(places(state), {
    calculate: async () => {
      state.place = { ...place, latitude: 36.9 };
      return route;
    },
  });
  assert.deepEqual(await moved.getDrivingDirections("p1", origin, new AbortController().signal), {
    ok: false,
    reason: "UNAVAILABLE",
  });
});

test("routes: public venue read, member route validates input and is never cached", async () => {
  const service = new PlaceDirectionsService(places({ place }), { calculate: async () => route });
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
      response.status(error && typeof error === "object" && "issues" in error ? 400 : 500).end();
    },
  );
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}`;
    const venue = await fetch(`${base}/public/p1/directions-venue`);
    assert.equal(venue.status, 200);
    assert.equal(venue.headers.get("cache-control"), "no-store");
    const post = (body: unknown) =>
      fetch(`${base}/member/p1/driving-directions`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
    const good = await post({ origin });
    assert.equal(good.status, 200);
    assert.equal(good.headers.get("cache-control"), "private, no-store");
    assert.equal(((await good.json()) as { ok: boolean }).ok, true);
    for (const body of [{}, { origin: { latitude: 99, longitude: 0 } }, { origin, extra: 1 }]) {
      assert.equal((await post(body)).status, 400);
    }
  } finally {
    server.close();
  }
});
