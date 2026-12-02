import assert from "node:assert/strict";
import test from "node:test";
import { createRideApi } from "../packages/frontend/src/rides/api.js";

test("Ride geocoding sends exact address and coordinates only in authenticated request bodies", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; init: RequestInit }> = [];
  globalThis.fetch = async (input, init = {}) => {
    requests.push({ url: String(input), init });
    return Response.json(
      requests.length === 1
        ? [{ label: "Address result", latitude: 36.8, longitude: 10.2 }]
        : { label: "Reverse result", latitude: 36.8, longitude: 10.2 },
    );
  };
  try {
    const api = createRideApi({
      baseUrl: "https://api.example",
      getHeaders: () => ({ authorization: "Bearer member-session" }),
    });
    assert.equal(
      (await api.searchLocations("Exact private street 12"))[0]?.label,
      "Address result",
    );
    assert.equal((await api.reverseLocation(36.8, 10.2))?.label, "Reverse result");
    assert.equal(requests.length, 2);
    const expectedRoutes = ["/locations/search", "/locations/reverse"];
    for (const [index, request] of requests.entries()) {
      assert.equal(request.init.method, "POST");
      assert.equal(request.url, `https://api.example/api/v1/rides${expectedRoutes[index]}`);
      assert.equal(new URL(request.url).search, "");
      assert.equal(new Headers(request.init.headers).get("authorization"), "Bearer member-session");
    }
    assert.deepEqual(JSON.parse(String(requests[0]?.init.body)), {
      query: "Exact private street 12",
    });
    assert.deepEqual(JSON.parse(String(requests[1]?.init.body)), {
      latitude: 36.8,
      longitude: 10.2,
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
