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

test("provider diagnostics expose only allowlisted failure metadata", async () => {
  const cases = [
    {
      fetcher: async () => jsonResponse({ error: "secret response" }, 403),
      category: "http_error",
      status: 403,
    },
    {
      fetcher: async () => {
        throw new Error("secret address credential-bearing URL");
      },
      category: "transport_error",
      status: null,
    },
    {
      fetcher: async () => new Response("private response is not JSON"),
      category: "invalid_response",
      status: 200,
    },
    {
      fetcher: async () => jsonResponse({ features: "invalid" }),
      category: "invalid_response",
      status: 200,
    },
  ];
  for (const item of cases) {
    const provider = new StadiaRideStaticMapProvider({
      apiKey: "secret-key",
      fetcher: item.fetcher,
    });
    await assert.rejects(provider.searchLocations("Private address"), (error: unknown) => {
      assert.ok(error instanceof Error && "diagnostic" in error);
      assert.deepEqual(error.diagnostic, {
        provider: "stadiamaps",
        operation: "search",
        category: item.category,
        status: item.status,
      });
      assert.doesNotMatch(JSON.stringify(error), /secret|Private|credential|URL/);
      return true;
    });
  }
});

test("Google provider denial and malformed reverse results remain sanitized failures", async () => {
  const provider = new GoogleRideStaticMapProvider({
    apiKey: "secret-key",
    fetcher: async () =>
      jsonResponse({ status: "REQUEST_DENIED", error_message: "secret-key private address" }),
  });
  await assert.rejects(provider.searchLocations("Private address"), (error: unknown) => {
    assert.ok(error instanceof Error && "diagnostic" in error);
    assert.deepEqual(error.diagnostic, {
      provider: "google",
      operation: "search",
      category: "provider_denied",
      status: 200,
    });
    assert.doesNotMatch(JSON.stringify(error), /secret|Private|error_message/);
    return true;
  });
  const malformed = new GoogleRideStaticMapProvider({
    apiKey: "secret-key",
    fetcher: async () =>
      jsonResponse({ status: "OK", results: [{ formatted_address: "Private address" }] }),
  });
  await assert.rejects(
    malformed.reverseLocation({ latitude: 36, longitude: 10 }),
    (error: unknown) => error instanceof Error && "diagnostic" in error,
  );
});

test("configured providers retain successful search, reverse and empty-result semantics", async () => {
  const google = new GoogleRideStaticMapProvider({
    apiKey: "test-key",
    fetcher: async () =>
      jsonResponse({
        status: "OK",
        results: [
          { formatted_address: "Selected address", geometry: { location: { lat: 0, lng: 0 } } },
        ],
      }),
  });
  const stadia = new StadiaRideStaticMapProvider({
    apiKey: "test-key",
    fetcher: async () =>
      jsonResponse({
        features: [
          { properties: { label: "Selected address" }, geometry: { coordinates: [0, 0] } },
        ],
      }),
  });
  for (const provider of [google, stadia]) {
    assert.deepEqual(await provider.searchLocations("Selected address"), [
      { label: "Selected address", latitude: 0, longitude: 0 },
    ]);
    assert.deepEqual(await provider.reverseLocation({ latitude: 1, longitude: 2 }), {
      label: "Selected address",
      latitude: 1,
      longitude: 2,
    });
  }
  const empty = new StadiaRideStaticMapProvider({
    apiKey: "test-key",
    fetcher: async () => jsonResponse({ features: [] }),
  });
  assert.deepEqual(await empty.searchLocations("No matches"), []);
  assert.equal(await empty.reverseLocation({ latitude: 0, longitude: 0 }), null);
});

test("provider timeout classification does not retain the aborted URL or error", async () => {
  const provider = new StadiaRideStaticMapProvider({
    apiKey: "secret-key",
    fetcher: async (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener(
          "abort",
          () => reject(new Error("secret-key private coordinate URL")),
          { once: true },
        );
      }),
  });
  await assert.rejects(provider.searchLocations("Private address"), (error: unknown) => {
    assert.ok(error instanceof Error && "diagnostic" in error);
    assert.deepEqual(error.diagnostic, {
      provider: "stadiamaps",
      operation: "search",
      category: "timeout",
      status: null,
    });
    assert.doesNotMatch(JSON.stringify(error), /secret|Private|coordinate|URL/);
    return true;
  });
});
