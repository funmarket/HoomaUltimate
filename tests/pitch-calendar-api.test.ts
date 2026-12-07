import assert from "node:assert/strict";
import test from "node:test";
import { createPitchApi } from "../packages/frontend/src/pitch/api.js";

test("Pitch owner calendar API addresses one field and venue-local calendar period", async () => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return new Response(JSON.stringify({ days: [], slots: [] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const api = createPitchApi({ baseUrl: "http://api.test" });
    await api.getOwnerCalendarMonth("place/one", "field one", "2026-11");
    await api.getOwnerCalendarDay("place/one", "field one", "2026-11-30");
    assert.deepEqual(requests, [
      "http://api.test/api/v1/pitch/places/place%2Fone/resources/field%20one/calendar/month?month=2026-11",
      "http://api.test/api/v1/pitch/places/place%2Fone/resources/field%20one/calendar/day?date=2026-11-30",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Pitch customer calendar uses the public field availability endpoint", async () => {
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  globalThis.fetch = async (input) => {
    requests.push(String(input));
    return Response.json({
      resourceId: "field",
      resourceName: "Field",
      month: "2026-11",
      timeZone: "Africa/Tunis",
      days: [],
    });
  };
  try {
    const api = createPitchApi({ baseUrl: "http://api.test" });
    await api.getPublicCalendarMonth("place/one", "field one", "2026-11");
    await api.getPublicCalendarDay("place/one", "field one", "2026-11-30");
    assert.deepEqual(requests, [
      "http://api.test/api/public/v1/pitch/place%2Fone/resources/field%20one/calendar/month?month=2026-11",
      "http://api.test/api/public/v1/pitch/place%2Fone/resources/field%20one/calendar/day?date=2026-11-30",
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Pitch nearby availability keeps precise coordinates out of the request URL", async () => {
  const originalFetch = globalThis.fetch;
  let captured: { url: string; method: string; body?: string; cache?: RequestCache } | undefined;
  globalThis.fetch = async (input, init) => {
    captured = {
      url: String(input),
      method: init?.method ?? "GET",
      ...(typeof init?.body === "string" ? { body: init.body } : {}),
      ...(init?.cache ? { cache: init.cache } : {}),
    };
    return Response.json({ items: [], nextCursor: null });
  };
  try {
    const api = createPitchApi({ baseUrl: "http://api.test" });
    await api.searchAvailability({
      date: "2026-12-07",
      lat: 36.8,
      lng: 10.18,
      radiusKm: 25,
    });
    assert.deepEqual(captured, {
      url: "http://api.test/api/public/v1/pitch/search",
      method: "POST",
      body: JSON.stringify({ date: "2026-12-07", lat: 36.8, lng: 10.18, radiusKm: 25 }),
      cache: "no-store",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("Pitch block actions use the existing owner block routes and preserve the reason", async () => {
  const originalFetch = globalThis.fetch;
  const requests: { readonly url: string; readonly method: string; readonly body?: unknown }[] = [];
  globalThis.fetch = async (input, init) => {
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}),
    });
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  try {
    const api = createPitchApi({ baseUrl: "http://api.test" });
    await api.createScheduleBlock("place/one", "field one", {
      startsAt: "2026-11-30T10:00:00.000Z",
      endsAt: "2026-11-30T11:00:00.000Z",
      reason: "PHONE_RESERVATION",
    });
    await api.cancelScheduleBlock("place/one", "field one", "block/one");
    assert.deepEqual(requests, [
      {
        url: "http://api.test/api/v1/pitch/place%2Fone/resources/field%20one/blocks",
        method: "POST",
        body: {
          startsAt: "2026-11-30T10:00:00.000Z",
          endsAt: "2026-11-30T11:00:00.000Z",
          reason: "PHONE_RESERVATION",
        },
      },
      {
        url: "http://api.test/api/v1/pitch/place%2Fone/resources/field%20one/blocks/block%2Fone",
        method: "DELETE",
      },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
