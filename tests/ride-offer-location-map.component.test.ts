import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { PublicRideMapLocation } from "@hooma/contracts/rides";
import { RideOfferLocationMap } from "../packages/frontend/src/rides/RideOfferLocationMap.tsx";

test("Ride destination map mounts the shared interactive renderer for valid public coordinates", async () => {
  const render = await createRenderer();
  try {
    const html = render.render(
      React.createElement(RideOfferLocationMap, {
        label: "Stadium",
        location: { label: "Stadium", latitude: 36.8, longitude: 10.18 },
        fallbackUrl: "/fallback-map.svg",
      }),
    );
    assert.match(html, /aria-label="Map of Stadium"/);
    assert.match(html, /class="osm-map-skeleton"/);
    assert.doesNotMatch(html, /fallback-map\.svg/);
  } finally {
    render.close();
  }
});

test("Ride destination map keeps the existing preview for missing or invalid coordinates", async () => {
  const render = await createRenderer();
  const renderMap = (location: PublicRideMapLocation | null) =>
    render.render(
      React.createElement(RideOfferLocationMap, {
        label: "Stadium",
        location,
        fallbackUrl: "/fallback-map.svg",
      }),
    );
  try {
    assert.match(renderMap(null), /src="\/fallback-map\.svg"/);
    assert.match(
      renderMap({ label: "Stadium", latitude: 91, longitude: 10.18 }),
      /src="\/fallback-map\.svg"/,
    );
    assert.match(
      renderMap({ label: "Stadium", latitude: 36.8, longitude: Number.NaN }),
      /src="\/fallback-map\.svg"/,
    );
  } finally {
    render.close();
  }
});

async function createRenderer() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  const { renderToStaticMarkup } = await import("react-dom/server");
  return {
    render: (element: React.ReactElement) => renderToStaticMarkup(element),
    close: () => {
      if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
      else Reflect.deleteProperty(globalThis, "window");
      if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
      else Reflect.deleteProperty(globalThis, "React");
      dom.window.close();
    },
  };
}
