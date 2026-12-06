import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function failure(status: number, code: string): Response {
  return json({ error: { code, message: code } }, status);
}

const trip = {
  id: "request-1",
  context: "GENERAL",
  status: "MATCHED",
  destination: { type: "CUSTOM", label: "Airport" },
  pickupAreaLabel: "La Marsa",
  desiredDepartureAt: "2030-01-01T10:00:00.000Z",
  passengerCount: 1,
  compensationTerms: { type: "FREE" },
  note: null,
  expiresAt: "2030-01-02T10:00:00.000Z",
  createdAt: "2026-12-01T10:00:00.000Z",
  updatedAt: "2026-12-01T10:00:00.000Z",
};

async function harness(url: string, handler: (url: string, method: string) => Response) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    FormData: dom.window.FormData,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  Object.defineProperty(dom.window.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const target = String(input);
    calls.push(`${init?.method ?? "GET"} ${target}`);
    return handler(target, init?.method ?? "GET");
  };
  const mount = (element: unknown) =>
    testing.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        element as never,
      ),
    );
  return {
    React,
    testing,
    calls,
    mount,
    restore() {
      testing.cleanup();
      globalThis.fetch = originalFetch;
    },
  };
}

test("lift receipt reads only the own-reply record and shows no pickup, GPS or contact data", async () => {
  const h = await harness("http://localhost/rides/requests/request-1/lift", (url) =>
    url.endsWith("/lift-responses/mine/receipt")
      ? json({
          id: "reply-1",
          rideRequestId: "request-1",
          status: "ACCEPTED",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-01T10:05:00.000Z",
          resolvedAt: "2026-12-01T10:05:00.000Z",
          request: trip,
        })
      : failure(404, "NOT_STUBBED"),
  );
  try {
    const { RideLiftReceiptPage } =
      await import("../packages/frontend/src/rides/RideLiftReceiptPage");
    const view = h.mount(h.React.createElement(RideLiftReceiptPage, { requestId: "request-1" }));
    await h.testing.waitFor(() => assert.ok(view.getByText(/YOUR LIFT REPLY · ACCEPTED/)));
    assert.ok(view.getByText("Airport"));
    assert.ok(view.getByText(/Exact pickup stays private to the requester/));
    assert.equal(
      view.container.querySelectorAll("a[href*='maps'], a[href^='geo:'], iframe, canvas").length,
      0,
    );
    assert.ok(!/\d{1,3}\.\d{4,}/.test(view.container.textContent ?? ""));
    assert.ok(
      h.calls.every((call) => !call.includes("/public/")),
      h.calls.join("\n"),
    );
    assert.ok(h.calls.some((call) => call.endsWith("/lift-responses/mine/receipt")));
  } finally {
    h.restore();
  }
});

test("lift receipt clears private state and shows a denial for an unrelated or removed responder", async () => {
  let allow = true;
  const h = await harness("http://localhost/rides/requests/request-1/lift", () =>
    allow
      ? json({
          id: "reply-1",
          rideRequestId: "request-1",
          status: "PENDING",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-01T10:00:00.000Z",
          resolvedAt: null,
          request: { ...trip, status: "OPEN" },
        })
      : failure(404, "RIDE_LIFT_RESPONSE_NOT_FOUND"),
  );
  try {
    const { RideLiftReceiptPage } =
      await import("../packages/frontend/src/rides/RideLiftReceiptPage");
    const element = (requestId: string) =>
      h.React.createElement(RideLiftReceiptPage, { requestId });
    const view = h.mount(element("request-1"));
    await h.testing.waitFor(() => assert.ok(view.getByText("Airport")));
    allow = false;
    // A route change to another request shows no cached private trip while the denial loads.
    view.rerender(
      h.React.createElement(
        (await import("../packages/frontend/src/context")).HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        element("request-2"),
      ),
    );
    await h.testing.waitFor(() => assert.ok(view.getByText("Lift reply not found.")));
    assert.equal(view.queryByText("Airport"), null);
  } finally {
    h.restore();
  }
});

test("Athletes Ride panel lists only the exact scoped feed and opens the exact scoped detail", async () => {
  const item = {
    id: "request-9",
    destination: { type: "CUSTOM", label: "Stadium" },
    pickupAreaLabel: "Menzah",
    desiredDepartureAt: "2099-01-01T10:00:00.000Z",
    expiresAt: "2099-01-01T09:00:00.000Z",
    passengerCount: 2,
    compensationTerms: { type: "FREE" },
    href: "/x",
  };
  const h = await harness("http://localhost/athletes/club-1", (url) =>
    url.includes("/api/v1/rides/athletes-communities/club-1/requests")
      ? json({ items: [item], nextCursor: null })
      : failure(404, "NOT_STUBBED"),
  );
  try {
    const { RideAthletesRequestsPanel } =
      await import("../packages/frontend/src/rides/RideAthletesRequestsPanel");
    const view = h.mount(
      h.React.createElement(RideAthletesRequestsPanel, { athletesCommunityId: "club-1" }),
    );
    await h.testing.waitFor(() => assert.ok(view.getByText("Stadium")));
    const link = view.getByRole("link", { name: "Open request" });
    assert.equal(link.getAttribute("href"), "/rides/requests/request-9?athletes=club-1");
    assert.ok(h.calls.every((call) => call.includes("/athletes-communities/club-1/requests")));
  } finally {
    h.restore();
  }
});

test("Athletes Ride panel renders nothing for a non-member denial", async () => {
  const h = await harness("http://localhost/athletes/club-1", () =>
    failure(403, "RIDE_REQUEST_ATHLETES_FEED_FORBIDDEN"),
  );
  try {
    const { RideAthletesRequestsPanel } =
      await import("../packages/frontend/src/rides/RideAthletesRequestsPanel");
    const view = h.mount(
      h.React.createElement(RideAthletesRequestsPanel, { athletesCommunityId: "club-1" }),
    );
    await h.testing.waitFor(() => assert.ok(view.container.textContent !== undefined));
    await h.testing.waitFor(() => assert.equal(view.queryByText("Loading"), null));
    assert.equal(view.queryByRole("link", { name: "Open request" }), null);
  } finally {
    h.restore();
  }
});

test("Athletes scoped Request detail uses the scoped read and never falls back to the public read", async () => {
  const h = await harness("http://localhost/rides/requests/request-1?athletes=club-1", (url) => {
    if (url.includes("/api/v1/rides/athletes-communities/club-1/requests/request-1"))
      return failure(404, "RIDE_REQUEST_NOT_FOUND");
    if (url.endsWith("/manage")) return failure(404, "RIDE_REQUEST_NOT_FOUND");
    if (url.includes("/lift-responses")) return json([]);
    return json({ ...trip, status: "OPEN" });
  });
  try {
    const { RideRequestDetailPage } =
      await import("../packages/frontend/src/rides/RideRequestDetailPage");
    const view = h.mount(h.React.createElement(RideRequestDetailPage, { requestId: "request-1" }));
    await h.testing.waitFor(() => assert.ok(view.container.querySelector(".ride-state.error")));
    assert.equal(view.queryByText("Airport"), null);
    assert.ok(
      h.calls.some((call) => call.includes("/athletes-communities/club-1/requests/request-1")),
    );
    assert.ok(
      h.calls.every((call) => !call.includes("/api/public/v1/rides/requests/request-1")),
      h.calls.join("\n"),
    );
  } finally {
    h.restore();
  }
});
