// A parent re-render that passes a new inline `onAccessLost` must not restart the venue load.
import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("a new onAccessLost callback does not restart loading", async () => {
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
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const testing = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { VenueDirections } = await import("../packages/frontend/src/maps/VenueDirections.tsx");

    let loads = 0;
    const venue = {
      coordinates: { latitude: 36.8, longitude: 10.18 },
      label: "Pickup",
      address: "",
      routingAvailable: false,
    };
    const load = async () => {
      loads += 1;
      return venue;
    };
    const routeFrom = async () => ({ ok: false as const, reason: "UNAVAILABLE" as const });
    const transport = { baseUrl: "http://localhost" };
    const tree = (tag: string) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(VenueDirections, {
          summary: "Pickup map and directions",
          load,
          routeFrom,
          tileFree: true,
          onAccessLost: () => void tag,
        }),
      );
    const view = testing.render(tree("first"));
    const details = view.container.querySelector("details")!;
    details.open = true;
    testing.fireEvent(details, new (globalThis.Event as typeof Event)("toggle"));
    await testing.waitFor(() => assert.equal(loads, 1));
    view.rerender(tree("second"));
    view.rerender(tree("third"));
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(loads, 1);
    testing.cleanup();
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
