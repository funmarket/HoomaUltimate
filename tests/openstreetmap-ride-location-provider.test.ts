import assert from "node:assert/strict";
import test from "node:test";
import { OpenStreetMapLocationProvider } from "../apps/api/src/modules/geolocation/infrastructure/openstreetmap-location.provider.js";

class FakeRedis {
  readonly values = new Map<string, string>();
  readonly commands: string[][] = [];

  async command(parts: readonly string[]) {
    this.commands.push([...parts]);
    if (parts[0] === "EVAL") return 0;
    if (parts[0] === "GET") return this.values.get(parts[1]!) ?? null;
    if (parts[0] === "SET") {
      this.values.set(parts[1]!, parts[2]!);
      return "OK";
    }
    throw new Error(`Unexpected Redis command ${parts[0]}`);
  }
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json" },
  });
}

test("address search uses the configured OpenStreetMap-compatible endpoint and parses candidates", async () => {
  const redis = new FakeRedis();
  let requestUrl = "";
  let requestHeaders: HeadersInit | undefined;
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis,
    fetcher: async (input, init) => {
      requestUrl = String(input);
      requestHeaders = init?.headers;
      return jsonResponse([
        {
          display_name: "Tunis, Tunisia",
          lat: "36.8065",
          lon: "10.1815",
          osm_type: "relation",
          osm_id: 123,
          category: "boundary",
          type: "administrative",
          namedetails: {
            name: "تونس",
            "name:fr": "Tunis",
            "name:en": "Tunis",
            private: "ignored",
          },
          address: {
            city: "Tunis",
            neighbourhood: "El Menzah",
            country: "Tunisia",
            country_code: "tn",
            state: 7,
            private: "ignored",
          },
        },
      ]);
    },
  });

  const result = await provider.searchLocations(" Tunis   Tunisia ");
  const wire = JSON.parse(JSON.stringify(result));
  assert.deepEqual(wire, [
    {
      label: "Tunis, Tunisia",
      latitude: 36.8065,
      longitude: 10.1815,
      external: {
        provider: "openstreetmap",
        reference: "relation/123",
        category: "boundary",
        type: "administrative",
        names: { local: "تونس", fr: "Tunis", en: "Tunis" },
        address: {
          locality: "Tunis",
          neighborhood: "El Menzah",
          country: "Tunisia",
          countryCode: "TN",
        },
      },
    },
  ]);
  assert.deepEqual(await provider.searchLocations("Tunis Tunisia"), wire);
  const url = new URL(requestUrl);
  assert.equal(url.origin, "https://nominatim.openstreetmap.org");
  assert.equal(url.pathname, "/search");
  assert.equal(url.searchParams.get("q"), "Tunis Tunisia");
  assert.equal(url.searchParams.get("format"), "jsonv2");
  assert.equal(url.searchParams.get("limit"), "5");
  assert.equal(url.searchParams.get("addressdetails"), "1");
  assert.equal(url.searchParams.get("namedetails"), "1");
  assert.equal(
    new Headers(requestHeaders).get("user-agent"),
    "HOOMA Ride (https://hooma.example.test)",
  );
});

test("identical address searches use a hashed Redis cache key and do not repeat external requests", async () => {
  const redis = new FakeRedis();
  let calls = 0;
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis,
    fetcher: async () => {
      calls++;
      return jsonResponse([
        { display_name: "Tunis", lat: "36.8", lon: "10.1" },
      ]);
    },
  });

  await provider.searchLocations("Private address");
  await provider.searchLocations(" Private   address ");

  assert.equal(calls, 1);
  assert.ok(
    redis.commands.some(
      (parts) => parts[0] === "SET" && parts[1]?.includes("geocoder-cache"),
    ),
  );
  assert.ok(
    redis.commands.every((parts) => !parts[1]?.includes("Private address")),
  );
});

test("reverse lookup preserves the requested point and returns the OpenStreetMap description", async () => {
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis: new FakeRedis(),
    fetcher: async (input) => {
      const url = new URL(String(input));
      assert.equal(url.pathname, "/reverse");
      assert.equal(url.searchParams.get("lat"), "36.8");
      assert.equal(url.searchParams.get("lon"), "10.1");
      return jsonResponse({
        display_name: "Tunis",
        lat: "36.80001",
        lon: "10.10001",
      });
    },
  });

  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        await provider.reverseLocation({ latitude: 36.8, longitude: 10.1 }),
      ),
    ),
    {
      label: "Tunis",
      external: { provider: "openstreetmap", names: {}, address: {} },
      latitude: 36.8,
      longitude: 10.1,
    },
  );
});

test("malformed geocoder results fail closed with sanitized diagnostics", async () => {
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis: new FakeRedis(),
    fetcher: async () => jsonResponse([{ display_name: "Private address" }]),
  });

  await assert.rejects(
    provider.searchLocations("Private address"),
    (error: unknown) => {
      assert.ok(error instanceof Error && "diagnostic" in error);
      assert.deepEqual(error.diagnostic, {
        provider: "openstreetmap",
        operation: "search",
        category: "invalid_response",
        status: 200,
      });
      assert.doesNotMatch(JSON.stringify(error), /Private address/);
      return true;
    },
  );
});

test("Nominatim application-wide request pacing uses a shared Redis reservation", async () => {
  const redis = new FakeRedis();
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis,
    fetcher: async () => jsonResponse([]),
  });
  await provider.searchLocations("Tunis");
  const command = redis.commands.find((parts) => parts[0] === "EVAL");
  assert.ok(command);
  assert.equal(command[3], "hooma:ride:openstreetmap:geocoder-next:v1");
  assert.equal(command[4], "1100");
  assert.equal(command[5], "4500");
});

test("search fails closed when the shared provider queue is full", async () => {
  const redis = new FakeRedis();
  redis.command = async (parts) => {
    redis.commands.push([...parts]);
    if (parts[0] === "EVAL") return -1;
    if (parts[0] === "GET") return null;
    throw new Error(`Unexpected Redis command ${parts[0]}`);
  };
  let fetchCalled = false;
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis,
    fetcher: async () => {
      fetchCalled = true;
      return jsonResponse([]);
    },
  });

  await assert.rejects(provider.searchLocations("Tunis"), (error: unknown) => {
    assert.ok(error instanceof Error && "diagnostic" in error);
    assert.equal(error.diagnostic.category, "rate_limited");
    return true;
  });
  assert.equal(fetchCalled, false);
});

test("explicit point lookup uses the common throttle and bypasses the shared result cache", async () => {
  const redis = new FakeRedis();
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA (https://hooma.example.test)",
    redis,
    fetcher: async () =>
      jsonResponse({ display_name: "Tunis", lat: "36.8", lon: "10.1" }),
  });
  const point = { latitude: 0, longitude: 0 };
  assert.deepEqual(
    JSON.parse(
      JSON.stringify(
        await provider.reverseLocation(point, { bypassCache: true }),
      ),
    ),
    {
      ...point,
      label: "Tunis",
      external: { provider: "openstreetmap", names: {}, address: {} },
    },
  );
  assert.equal(redis.commands.length, 1);
  assert.equal(redis.commands[0]?.[0], "EVAL");
});

test("place names are an open language set, ordered by the requested languages, and carry accept-language", async () => {
  const redis = new FakeRedis();
  const urls: string[] = [];
  const provider = new OpenStreetMapLocationProvider({
    baseUrl: "https://nominatim.openstreetmap.org",
    userAgent: "HOOMA Ride (https://hooma.example.test)",
    redis,
    fetcher: async (input) => {
      urls.push(String(input));
      return jsonResponse([
        {
          display_name: "Lisboa, Portugal",
          lat: "38.72",
          lon: "-9.14",
          namedetails: {
            name: "Lisboa",
            "name:es": "Lisboa",
            "name:pt-BR": "Lisboa",
            "name:zh-Hans": "里斯本",
            "name:fr": "Lisbonne",
            "name:left": "ignored",
            "name:etymology": "ignored",
            "name:wikidata": "ignored",
          },
        },
      ]);
    },
  });

  const [place] = await provider.searchLocations("Lisboa", {
    languages: ["pt-BR", "es", "xx!"],
  });
  assert.deepEqual(Object.keys(place!.external!.names), [
    "local",
    "pt-BR",
    "es",
    "fr",
    "zh-Hans",
  ]);
  assert.equal(place!.external!.names["zh-Hans"], "里斯本");
  assert.equal(
    new URL(urls[0]!).searchParams.get("accept-language"),
    "pt-BR,es",
  );

  // A different language preference is a different cache entry; none sends no locale at all.
  await provider.searchLocations("Lisboa", { languages: ["fr"] });
  await provider.searchLocations("Lisboa");
  assert.equal(urls.length, 3);
  assert.equal(new URL(urls[2]!).searchParams.has("accept-language"), false);
});
