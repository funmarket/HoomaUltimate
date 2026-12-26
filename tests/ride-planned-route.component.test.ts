// The Offer owner's planned route is a snapshot: a changed journey key removes the obsolete route and
// the displayed destination is the one returned with the route (no second request).
import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("a changed journey key drops the route; the destination comes with the route", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const paths: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    paths.push(new URL(String(input)).pathname);
    return new Response(
      JSON.stringify({
        ok: true,
        route: {
          distanceMeters: 1200,
          durationSeconds: 180,
          geometry: {
            type: "LineString",
            coordinates: [
              [10, 37],
              [10.18, 36.8],
            ],
          },
          calculatedAt: Date.now(),
        },
        departureBasis: { kind: "IMMEDIATE" },
        destination: { label: "Stade Olympique", latitude: 36.8, longitude: 10.18 },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const testing = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { RidePlannedRoute } =
      await import("../packages/frontend/src/rides/RidePlannedRoute.tsx");
    const transport = { baseUrl: "http://localhost" };
    const drawn: unknown[] = [];
    const onRoute = (geometry: unknown) => void drawn.push(geometry);
    const tree = (journeyKey: string) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(RidePlannedRoute, { offerId: "o1", journeyKey, onRoute }),
      );
    const view = testing.render(tree("a"));
    testing.fireEvent.click(view.getByRole("button", { name: "Show my planned route" }));
    await testing.waitFor(() => assert.ok(view.getByText("Road distance")));
    assert.ok(paths.some((path) => path.endsWith("/offers/o1/planned-route")));
    assert.ok(!paths.some((path) => path.endsWith("/directions-venue")));
    assert.ok(view.getByText(/not your live position/));
    // The metrics render first; the route reaches the map in the effect that follows.
    await testing.waitFor(() => assert.ok(drawn.at(-1), "the route is handed to the page's map"));
    view.rerender(tree("a"));
    assert.ok(view.queryByText("Road distance"));
    view.rerender(tree("b"));
    await testing.waitFor(() => assert.equal(view.queryByText("Road distance"), null));
    assert.equal(view.queryByText(/not your live position/), null);
    await testing.waitFor(() => assert.equal(drawn.at(-1), null));
    testing.cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
