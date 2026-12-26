// The Offer owner's planned route: owner-only, no client coordinates, scheduled vs immediate basis,
// ended Offers excluded and stale results discarded. Stubbed Ride reads and a fixture provider.
import assert from "node:assert/strict";
import test from "node:test";
import { RideError } from "../apps/api/src/modules/rides/shared/domain/ride-error.js";
import {
  RidePlannedRouteService,
  type RidePlannedRouteReader,
} from "../apps/api/src/modules/rides/trip/application/ride-planned-route.service.js";
import type { RoutingProvider } from "../apps/api/src/modules/routing/application/routing-provider.js";

const NOW = Date.parse("2026-12-11T10:00:00Z");
const origin = { label: "Home", latitude: 37, longitude: 10 };
const destination = { label: "Stade", latitude: 36.8, longitude: 10.18 };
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
type Stop = {
  sequence: number;
  placeId: null;
  areaLabel: string;
  latitude: number | null;
  longitude: number | null;
};
type Offer = { status: string; departureAt: string; originLocation: typeof origin | null };
const future = "2026-12-11T12:00:00.000Z";
const signal = () => new AbortController().signal;
const provider = (calculate?: RoutingProvider["calculate"]): RoutingProvider => ({
  calculate: calculate ?? (async () => ({ ok: true, payload })),
});
function reader(state: {
  offer: Offer;
  destination: typeof destination | null;
  stops?: Stop[];
}): RidePlannedRouteReader {
  return {
    getMyOffer: async (driver) => {
      if (driver !== "owner")
        throw new RideError("RIDE_OFFER_MANAGE_FORBIDDEN", "Ride offer owner access required");
      return state.offer;
    },
    getOfferStops: async () => ({ items: state.stops ?? [] }),
    getPublicOfferMapLocation: async () => state.destination,
  };
}
const open = (): Offer => ({ status: "OPEN", departureAt: future, originLocation: origin });
const service = (state: Parameters<typeof reader>[0], p?: RoutingProvider) =>
  new RidePlannedRouteService(reader(state), p ?? provider(), () => NOW);

test("only the owner has a route, from their saved origin to the public destination, no client input", async () => {
  const sent: unknown[] = [];
  const s = service(
    { offer: open(), destination },
    provider(async (request) => {
      sent.push(request);
      return { ok: true, payload };
    }),
  );
  const result = await s.getPlannedRoute("owner", "o1", signal());
  assert.equal(result.ok, true);
  // The destination the route was calculated for travels with it: one consistent snapshot.
  assert.deepEqual(result.ok && result.destination, destination);
  assert.deepEqual(sent, [
    {
      profile: "DRIVING",
      points: [
        { latitude: 37, longitude: 10 },
        { latitude: 36.8, longitude: 10.18 },
      ],
    },
  ]);
  await assert.rejects(s.getPlannedRoute("passenger", "o1", signal()), {
    code: "RIDE_OFFER_MANAGE_FORBIDDEN",
  });
});

test("the route passes through every stop that has a point, in order, and a moved stop discards it", async () => {
  const stop = (sequence: number, latitude: number | null): Stop => ({
    sequence,
    placeId: null,
    areaLabel: `Stop ${sequence}`,
    latitude,
    longitude: latitude === null ? null : 10.1,
  });
  const state = {
    offer: open(),
    destination,
    stops: [stop(0, 36.95), stop(1, null), stop(2, 36.9)],
  };
  const latitudes: number[][] = [];
  let move = false;
  const s = service(
    state,
    provider(async ({ points }) => {
      latitudes.push(points.map((point) => point.latitude));
      if (move) state.stops = [stop(0, 36.96)];
      return { ok: true, payload };
    }),
  );
  assert.equal((await s.getPlannedRoute("owner", "o1", signal())).ok, true);
  assert.deepEqual(latitudes, [[37, 36.95, 36.9, 36.8]]);
  move = true;
  assert.deepEqual(await s.getPlannedRoute("owner", "o1", signal()), {
    ok: false,
    reason: "UNAVAILABLE",
  });
});

test("a future departure is the scheduled basis; departed or overdue Offers are immediate", async () => {
  const basis = async (offer: Offer) => {
    const r = await service({ offer, destination }).getPlannedRoute("owner", "o1", signal());
    return r.ok ? r.departureBasis : r;
  };
  assert.deepEqual(await basis(open()), { kind: "SCHEDULED", departureAt: future });
  assert.deepEqual(await basis({ ...open(), status: "FULL" }), {
    kind: "SCHEDULED",
    departureAt: future,
  });
  assert.deepEqual(await basis({ ...open(), status: "DEPARTED" }), { kind: "IMMEDIATE" });
  assert.deepEqual(await basis({ ...open(), departureAt: "2026-12-11T09:00:00.000Z" }), {
    kind: "IMMEDIATE",
  });
});

test("ended Offers, a missing origin or destination and a missing provider give no route", async () => {
  const unavailable = { ok: false, reason: "UNAVAILABLE" };
  for (const status of ["CANCELLED", "EXPIRED", "COMPLETED"]) {
    assert.deepEqual(
      await service({ offer: { ...open(), status }, destination }).getPlannedRoute(
        "owner",
        "o1",
        signal(),
      ),
      unavailable,
    );
  }
  assert.deepEqual(
    await service({ offer: { ...open(), originLocation: null }, destination }).getPlannedRoute(
      "owner",
      "o1",
      signal(),
    ),
    unavailable,
  );
  assert.deepEqual(
    await service({ offer: open(), destination: null }).getPlannedRoute("owner", "o1", signal()),
    unavailable,
  );
  assert.deepEqual(
    await new RidePlannedRouteService(
      reader({ offer: open(), destination }),
      undefined,
      () => NOW,
    ).getPlannedRoute("owner", "o1", signal()),
    unavailable,
  );
});

test("a change that keeps the same IMMEDIATE basis still invalidates the route", async () => {
  const overdue = (): Offer => ({ ...open(), departureAt: "2026-12-11T09:00:00.000Z" });
  for (const change of [
    (state: { offer: Offer }) => (state.offer = { ...state.offer, status: "FULL" }),
    (state: { offer: Offer }) =>
      (state.offer = { ...state.offer, departureAt: "2026-12-11T08:00:00.000Z" }),
  ]) {
    const state = { offer: overdue(), destination };
    const s = service(
      state,
      provider(async () => {
        change(state);
        return { ok: true, payload };
      }),
    );
    assert.deepEqual(await s.getPlannedRoute("owner", "o1", signal()), {
      ok: false,
      reason: "UNAVAILABLE",
    });
  }
});

test("provider failures stay typed and a journey changed during the route is discarded", async () => {
  assert.deepEqual(
    await service(
      { offer: open(), destination },
      provider(async () => ({ ok: false, reason: "NO_ROUTE" })),
    ).getPlannedRoute("owner", "o1", signal()),
    { ok: false, reason: "NO_ROUTE" },
  );
  for (const change of [
    (state: { offer: Offer }) => (state.offer = { ...state.offer, status: "CANCELLED" }),
    (state: { offer: Offer }) =>
      (state.offer = { ...state.offer, departureAt: "2026-12-11T13:00:00.000Z" }),
    (state: { offer: Offer }) =>
      (state.offer = { ...state.offer, originLocation: { ...origin, latitude: 37.1 } }),
  ]) {
    const state = { offer: open(), destination };
    const s = service(
      state,
      provider(async () => {
        change(state);
        return { ok: true, payload };
      }),
    );
    assert.deepEqual(await s.getPlannedRoute("owner", "o1", signal()), {
      ok: false,
      reason: "UNAVAILABLE",
    });
  }
});
