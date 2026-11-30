import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { PlaceLocationMap } from "../packages/frontend/src/places/PlaceLocationMap.tsx";

test("Place location map treats missing coordinates as unavailable and zero as valid", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", { value: React, configurable: true });
    const { renderToStaticMarkup } = await import("react-dom/server");
    const base = {
      id: "place-1",
      slug: "place",
      name: "Test place",
      address: "Main street",
      city: null,
      houma: null,
      latitude: null,
      longitude: null,
      phone: null,
      websiteUrl: null,
      imageUrl: null,
      images: [],
      description: null,
      category: null,
      email: null,
      menuItems: [],
      submissionOrigin: null,
    } satisfies PublicPlaceSummary;
    const missing = renderToStaticMarkup(React.createElement(PlaceLocationMap, { place: base }));
    assert.match(missing, /Location map unavailable until coordinates are added\./);

    const zero = renderToStaticMarkup(
      React.createElement(PlaceLocationMap, {
        place: { ...base, latitude: 0, longitude: 0 },
      }),
    );
    assert.match(zero, /class="osm-map-skeleton"/);
    assert.doesNotMatch(zero, /Location map unavailable/);

    const invalid = renderToStaticMarkup(
      React.createElement(PlaceLocationMap, {
        place: { ...base, latitude: 91, longitude: 0 },
      }),
    );
    assert.match(invalid, /Location map unavailable until coordinates are added\./);
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
