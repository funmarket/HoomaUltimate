// "Where to?" hands its choice to the request form in a link, and asks who is going around a point.
import assert from "node:assert/strict";
import test from "node:test";
import { rideNearQuerySchema } from "../packages/contracts/src/rides.js";
import { createRideApi } from "../packages/frontend/src/rides/api";
import { emptyDestination } from "../packages/frontend/src/rides/ride-view-model";
import {
  destinationFromQuery,
  destinationQuery,
} from "../packages/frontend/src/rides/where/destination-query";

test("a chosen destination survives the link to the request form", () => {
  for (const destination of [
    { ...emptyDestination, type: "PLACE" as const, placeId: "place-1" },
    {
      ...emptyDestination,
      customDestinationLabel: "Rue de Marseille, Tunis",
      customDestinationLocation: { latitude: 36.8, longitude: 10.18 },
    },
    {
      ...emptyDestination,
      customDestinationLabel: "Somewhere",
      customDestinationLocation: null,
    },
  ])
    assert.deepEqual(destinationFromQuery(destinationQuery(destination)), destination);
});

test("a link without a destination leaves the form empty, and a broken point is dropped", () => {
  assert.equal(destinationFromQuery(new URLSearchParams("toPoint=36.8,10.1")), null);
  assert.equal(destinationFromQuery(new URLSearchParams("to=%20")), null);
  for (const point of ["", ",", "36.8", "95,10", "a,b", "1,2,3"])
    assert.equal(
      destinationFromQuery(new URLSearchParams({ to: "Address", toPoint: point }))
        ?.customDestinationLocation,
      null,
      point,
    );
});

test("the list asks for a point the API reads back, and the API refuses a malformed one", async () => {
  const near = { latitude: -36.80001, longitude: 10.18 };
  const originalFetch = globalThis.fetch;
  let asked = "";
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    asked = new URL(String(input)).searchParams.get("near") ?? "";
    return new Response(JSON.stringify({ items: [], nextCursor: null }), {
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    await createRideApi({ baseUrl: "http://api.test" }).listOffers({ near });
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.deepEqual(rideNearQuerySchema.parse(asked), near);
  for (const wrong of ["", "36.8", "91,10", "x,y", ["1,2"]])
    assert.equal(rideNearQuerySchema.safeParse(wrong).success, false, String(wrong));
});
