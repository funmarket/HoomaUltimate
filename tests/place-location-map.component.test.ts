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

test("canonical venue matches preserve identity and nearby discovery uses valid eligible points", async () => {
  const { matchesPlaceQuery, reconcilePlaceLocations } =
    await import("../packages/frontend/src/places/place-discovery.ts");
  const makePlace = (id: string, name: string, longitude: number | null) =>
    ({
      id,
      name,
      latitude: 36.8,
      longitude,
      address: "Avenue de Tunis",
      city: "Tunis",
      houma: null,
    }) as PublicPlaceSummary;
  const cafe = makePlace("canonical", "Café de Tunis", 10.1);
  const point = { latitude: 36.8, longitude: 10.1 };
  assert.equal(matchesPlaceQuery(cafe, "CAFE Tunis"), true);
  assert.equal(matchesPlaceQuery(makePlace("arabic", "تُونِس", 10.1), "تونس"), true);
  const external = {
    label: "Café de Tunis",
    ...point,
    external: {
      provider: "openstreetmap" as const,
      names: { fr: "Café de Tunis" },
      address: {},
    },
  };
  const other = { ...external, longitude: 10.11 };
  assert.deepEqual(reconcilePlaceLocations([cafe], "cafe", [external, other]), [
    {
      ...point,
      label: cafe.address,
      canonicalPlace: {
        id: cafe.id,
        name: cafe.name,
        city: "Tunis",
        countryCode: null,
        houma: null,
      },
    },
    other,
  ]);
  const aliasOnly = {
    ...other,
    external: { ...other.external, names: { fr: "Café", ar: "مقهى" } },
  };
  assert.deepEqual(reconcilePlaceLocations([], "مَقْهَى", [other, aliasOnly]), [aliasOnly, other]);
  const near = makePlace("near", "Another place", 10.15);
  const far = makePlace("far", "Distant place", 11);
  const unmapped = makePlace("unmapped", "Unmapped place", null);
  const { isGeographicCoordinates } =
    await import("../packages/contracts/src/geolocation/coordinates.ts");
  const { withinRadiusNearestFirst } =
    await import("../packages/contracts/src/geolocation/nearby.ts");
  assert.deepEqual(
    withinRadiusNearestFirst(
      [far, near, unmapped, cafe],
      { lat: point.latitude, lng: point.longitude },
      25,
      (place) => (isGeographicCoordinates(place) ? place : null),
    ),
    [cafe, near],
  );
});
