import assert from "node:assert/strict";
import test from "node:test";
import { GoogleRideStaticMapProvider } from "../apps/api/src/modules/rides/infrastructure/google-ride-static-map-provider.js";
import { StadiaRideStaticMapProvider } from "../apps/api/src/modules/rides/infrastructure/stadia-ride-static-map-provider.js";

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("Google geocoding distinguishes provider failure from a genuine empty result", async () => {
  const denied = new GoogleRideStaticMapProvider({
    apiKey: "test-key",
    fetcher: async () => jsonResponse({ status: "OVER_QUERY_LIMIT", results: [] }),
  });
  await assert.rejects(denied.searchLocations("Tunis"));

  const unavailable = new GoogleRideStaticMapProvider({
    apiKey: "test-key",
    fetcher: async () => jsonResponse({}, 503),
  });
  await assert.rejects(unavailable.reverseLocation({ latitude: 36, longitude: 10 }));

  const noMatches = new GoogleRideStaticMapProvider({
    apiKey: "test-key",
    fetcher: async () => jsonResponse({ status: "ZERO_RESULTS", results: [] }),
  });
  assert.deepEqual(await noMatches.searchLocations("No such place"), []);
  assert.equal(await noMatches.reverseLocation({ latitude: 36, longitude: 10 }), null);
});

test("Stadia geocoding turns transport failure into a provider error", async () => {
  const provider = new StadiaRideStaticMapProvider({
    apiKey: "test-key",
    fetcher: async () => jsonResponse({}, 503),
  });
  await assert.rejects(provider.searchLocations("Tunis"));
  await assert.rejects(provider.reverseLocation({ latitude: 36, longitude: 10 }));
});
