// Participant directions to an Offer participation's agreed meeting point: authorization is the
// existing participation meeting-point read (stubbed), scoped to one participation.
import assert from "node:assert/strict";
import test from "node:test";
import { RideError } from "../apps/api/src/modules/rides/shared/domain/ride-error.js";
import {
  RideMeetingPointDirectionsService,
  type RideMeetingPointReader,
} from "../apps/api/src/modules/rides/trip/application/ride-meeting-point-directions.service.js";
import type { RoutingProvider } from "../apps/api/src/modules/routing/application/routing-provider.js";

type Point = {
  id: string;
  updatedAt: string;
  label: string;
  latitude: number | null;
  longitude: number | null;
};
const meeting: Point = {
  id: "m1",
  updatedAt: "2026-12-11T10:00:00.000Z",
  label: "Gare",
  latitude: 36.8,
  longitude: 10.18,
};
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
/** Only passenger-1 and the driver hold access to participation p1; nobody holds access to p2. */
function reader(state: { point: Point | null }): RideMeetingPointReader {
  return {
    getMeetingPoint: async (viewer, participationId) => {
      if (participationId !== "p1" || !["passenger-1", "driver"].includes(viewer) || !state.point) {
        throw new RideError("RIDE_MEETING_POINT_FORBIDDEN", "Ride meeting point is private");
      }
      return state.point;
    },
  };
}

test("the driver and that passenger have the venue; another passenger or participation is refused", async () => {
  const service = new RideMeetingPointDirectionsService(reader({ point: meeting }), provider());
  for (const viewer of ["driver", "passenger-1"]) {
    assert.deepEqual(await service.getVenue(viewer, "p1"), {
      coordinates: { latitude: 36.8, longitude: 10.18 },
      label: "Gare",
      address: "",
      routingAvailable: true,
    });
  }
  await assert.rejects(service.getVenue("passenger-2", "p1"), {
    code: "RIDE_MEETING_POINT_FORBIDDEN",
  });
  await assert.rejects(service.getVenue("passenger-1", "p2"), {
    code: "RIDE_MEETING_POINT_FORBIDDEN",
  });
  await assert.rejects(
    new RideMeetingPointDirectionsService(
      reader({ point: { ...meeting, latitude: null, longitude: null } }),
    ).getVenue("driver", "p1"),
    { code: "RIDE_MEETING_POINT_NOT_AVAILABLE" },
  );
});

test("the route runs from the caller's own origin to the server-read point; no provider means none", async () => {
  const sent: unknown[] = [];
  const service = new RideMeetingPointDirectionsService(
    reader({ point: meeting }),
    provider(async (request) => {
      sent.push(request);
      return { ok: true, payload };
    }),
  );
  assert.equal(
    (await service.getDrivingDirections("passenger-1", "p1", origin, signal())).ok,
    true,
  );
  assert.deepEqual(sent, [
    { profile: "DRIVING", points: [origin, { latitude: 36.8, longitude: 10.18 }] },
  ]);
  assert.deepEqual(
    await new RideMeetingPointDirectionsService(reader({ point: meeting })).getDrivingDirections(
      "passenger-1",
      "p1",
      origin,
      signal(),
    ),
    { ok: false, reason: "UNAVAILABLE" },
  );
});

test("access lost or a changed point during the route releases no route", async () => {
  const lost = { point: meeting as Point | null };
  await assert.rejects(
    new RideMeetingPointDirectionsService(
      reader(lost),
      provider(async () => {
        lost.point = null;
        return { ok: true, payload };
      }),
    ).getDrivingDirections("passenger-1", "p1", origin, signal()),
    { code: "RIDE_MEETING_POINT_FORBIDDEN" },
  );
  const moved = { point: meeting as Point | null };
  assert.deepEqual(
    await new RideMeetingPointDirectionsService(
      reader(moved),
      provider(async () => {
        moved.point = { ...meeting, latitude: 36.9, updatedAt: "2026-12-11T10:05:00.000Z" };
        return { ok: true, payload };
      }),
    ).getDrivingDirections("passenger-1", "p1", origin, signal()),
    { ok: false, reason: "UNAVAILABLE" },
  );
  // A→B→A: the values return to the original but the record was written again.
  const reverted = { point: meeting as Point | null };
  assert.deepEqual(
    await new RideMeetingPointDirectionsService(
      reader(reverted),
      provider(async () => {
        reverted.point = { ...meeting, updatedAt: "2026-12-11T10:06:00.000Z" };
        return { ok: true, payload };
      }),
    ).getDrivingDirections("passenger-1", "p1", origin, signal()),
    { ok: false, reason: "UNAVAILABLE" },
  );
  assert.deepEqual(
    await new RideMeetingPointDirectionsService(
      reader({ point: meeting }),
      provider(async () => ({ ok: false, reason: "NO_ROUTE" })),
    ).getDrivingDirections("driver", "p1", origin, signal()),
    { ok: false, reason: "NO_ROUTE" },
  );
});
