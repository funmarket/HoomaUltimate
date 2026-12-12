// Gear Up-owned directions: the venue is the public shop's canonical Place location; the route is
// the shared venue-directions flow (also exercised through Pitch and Place).
import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import { GearUpError } from "../apps/api/src/modules/gear-up/domain/gear-up-error.js";
import { GearUpDirectionsService } from "../apps/api/src/modules/gear-up/application/gear-up-directions.service.js";
import {
  createVenueDirectionsMemberRouter,
  createVenueDirectionsPublicRouter,
} from "../apps/api/src/modules/routing/http/venue-directions.routes.js";

type Place = { name: string; address: string; latitude: number | null; longitude: number | null };

function shops(state: { place: Place | null }) {
  return {
    getPublic: async () => {
      if (!state.place) throw new GearUpError("GEAR_UP_SHOP_NOT_FOUND", "Gear Up shop not found");
      return { place: state.place } as never;
    },
  };
}

const place: Place = { name: "Sport Zone", address: "Avenue 1", latitude: 36.8, longitude: 10.18 };
const origin = { latitude: 36.9, longitude: 10.1 };
const route = {
  ok: true as const,
  payload: {
    distanceMeters: 5000,
    durationSeconds: 600,
    geometry: {
      type: "LineString",
      coordinates: [
        [10.1, 36.9],
        [10.18, 36.8],
      ],
    },
  },
};

test("the venue is the public shop's location; missing coordinates give null; unlisted is 404", async () => {
  assert.deepEqual(await new GearUpDirectionsService(shops({ place })).getVenue("s1"), {
    coordinates: { latitude: 36.8, longitude: 10.18 },
    label: "Sport Zone",
    address: "Avenue 1",
    routingAvailable: false,
  });
  const none = new GearUpDirectionsService(
    shops({ place: { ...place, latitude: null, longitude: null } }),
  );
  assert.equal(await none.getVenue("s1"), null);
  await assert.rejects(new GearUpDirectionsService(shops({ place: null })).getVenue("s1"), {
    code: "GEAR_UP_SHOP_NOT_FOUND",
  });
});

test("routing is the provider's genuine route, unavailable without one, and dropped if the shop is delisted", async () => {
  const state: { place: Place | null } = { place };
  assert.deepEqual(
    await new GearUpDirectionsService(shops(state)).getDrivingDirections(
      "s1",
      origin,
      new AbortController().signal,
    ),
    { ok: false, reason: "UNAVAILABLE" },
  );
  const ok = new GearUpDirectionsService(shops(state), { calculate: async () => route });
  const result = await ok.getDrivingDirections("s1", origin, new AbortController().signal);
  assert.ok(result.ok);
  assert.equal(result.route.distanceMeters, 5000);

  const delisted = new GearUpDirectionsService(shops(state), {
    calculate: async () => {
      state.place = null;
      return route;
    },
  });
  assert.deepEqual(
    await delisted.getDrivingDirections("s1", origin, new AbortController().signal),
    {
      ok: false,
      reason: "UNAVAILABLE",
    },
  );
});

test("routes use the shop's placeId parameter and never cache an origin", async () => {
  const service = new GearUpDirectionsService(shops({ place }), { calculate: async () => route });
  const app = express();
  app.use(express.json());
  app.use("/shops", createVenueDirectionsPublicRouter(service, "placeId"));
  app.use("/member/shops", createVenueDirectionsMemberRouter(service, "placeId"));
  const server = app.listen(0);
  try {
    const { port } = server.address() as { port: number };
    const base = `http://127.0.0.1:${port}`;
    const venue = await fetch(`${base}/shops/s1/directions-venue`);
    assert.equal(venue.status, 200);
    assert.equal(venue.headers.get("cache-control"), "no-store");
    const post = await fetch(`${base}/member/shops/s1/driving-directions`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ origin }),
    });
    assert.equal(post.status, 200);
    assert.equal(post.headers.get("cache-control"), "private, no-store");
    assert.equal(((await post.json()) as { ok: boolean }).ok, true);
  } finally {
    server.close();
  }
});
