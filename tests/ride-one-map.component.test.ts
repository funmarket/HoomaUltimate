// A Ride page has one map: destination directions draw on it instead of opening a second one.
import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const route = {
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
};

test("destination directions and the planned route share the Ride's one map", async () => {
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
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    const body = path.endsWith("/planned-route")
      ? {
          ok: true,
          route,
          departureBasis: { kind: "IMMEDIATE" },
          destination: { label: "Stade", latitude: 36.8, longitude: 10.18 },
        }
      : path.endsWith("/directions-venue")
        ? {
            label: "Stade",
            address: "Stade",
            coordinates: { latitude: 36.8, longitude: 10.18 },
            routingAvailable: false,
          }
        : {};
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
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
    const { OfferMap } = await import("../packages/frontend/src/rides/offer-detail/OfferMap.tsx");
    const detail = {
      offer: {
        id: "o1",
        status: "OPEN",
        departureAt: new Date(Date.now() + 3_600_000).toISOString(),
        destination: { kind: "CUSTOM", label: "Stade" },
      },
      ownerOffer: { originLocation: null, customDestinationLocation: null },
      beforeDeparture: true,
      mapLocation: { label: "Stade", latitude: 36.8, longitude: 10.18 },
      mapPreviewUrl: "http://localhost/preview.svg",
      journeyPoints: [],
    };
    const view = testing.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(OfferMap, { detail: detail as never }),
      ),
    );
    const maps = () => view.container.querySelectorAll(".osm-map-section").length;
    const panel = view.container.querySelector("details")!;
    panel.open = true;
    testing.fireEvent(panel, new dom.window.Event("toggle"));
    await testing.waitFor(() =>
      assert.ok(view.getByText("Driving directions are currently unavailable.")),
    );
    assert.equal(maps(), 1);
    testing.fireEvent.click(view.getByRole("button", { name: "Show my planned route" }));
    await testing.waitFor(() => assert.ok(view.getByText("Road distance")));
    assert.equal(maps(), 1);
    assert.equal(view.queryByText("View driving route"), null);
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
