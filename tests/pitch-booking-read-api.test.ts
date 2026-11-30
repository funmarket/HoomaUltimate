import assert from "node:assert/strict";
import test from "node:test";
import { createPitchApi } from "../packages/frontend/src/pitch/api.js";

test("Pitch booking API targets customer history, owner history, and canonical detail routes", async () => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return new Response(JSON.stringify({ items: [], nextCursor: null }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  try {
    const api = createPitchApi({ baseUrl: "http://api.test" });
    await api.listMyBookings({ limit: 10 });
    await api.listPlaceBookings("place/with space", { cursor: "cursor-1" });
    await api.getBooking("booking/with space");
    assert.deepEqual(requests, [
      "http://api.test/api/v1/pitch/bookings/mine?limit=10",
      "http://api.test/api/v1/pitch/places/place%2Fwith%20space/bookings?cursor=cursor-1",
      "http://api.test/api/v1/pitch/bookings/booking%2Fwith%20space",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
