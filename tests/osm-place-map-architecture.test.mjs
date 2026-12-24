import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Places-owned OSM map renders after Watch events and before management", () => {
  const page = source("packages/frontend/src/places/PlaceDetailPage.tsx");
  assert.match(
    page,
    /<PlaceLocationMap place=\{place\} markerSrc="\/brand\/map-pin-places\.svg" \/>/,
  );
  assert.ok(
    page.indexOf('<section className="place-events-section"') < page.indexOf("<PlaceLocationMap"),
  );
  assert.ok(
    page.indexOf("<PlaceLocationMap") < page.indexOf('<details className="place-owner-tools">'),
  );
  assert.match(page, /href=\{openStreetMapHref\(place\)\}/);
  assert.doesNotMatch(page, /google\.com\/maps/);
});

test("Pitch uses the shared on-demand directions below the contact card and before claim workflow", () => {
  const page = source("packages/frontend/src/pitch/PitchDetailPage.tsx");
  assert.match(page, /<PitchVenueDirections placeId=\{place\.id\} \/>/);
  assert.match(
    page,
    /<PlaceLocationMap place=\{place\} markerSrc="\/brand\/map-pin-registered-pitch\.svg" \/>/,
  );
  assert.ok(page.indexOf('className="pitch-contact-card"') < page.indexOf("<PitchVenueDirections"));
  assert.ok(
    page.indexOf("<PitchVenueDirections") <
      page.indexOf("{claimOpen && !hasActiveVerifiedOwnership"),
  );
  assert.match(page, /href=\{openStreetMapHref\(place\)\}/);
  assert.doesNotMatch(page, /google\.com\/maps/);
  const directions = source("packages/frontend/src/pitch/PitchVenueDirections.tsx");
  assert.match(directions, /<SignedInVenueDirections/);
  assert.doesNotMatch(directions, /google/i);
  const shared = source("packages/frontend/src/maps/SignedInVenueDirections.tsx");
  assert.match(shared, /<VenueDirections/);
  assert.doesNotMatch(shared, /google/i);
});

test("Team match details reuse the approved Pitch directions for the game's own Pitch", () => {
  const page = source("packages/frontend/src/teams/TeamGamePage.tsx");
  assert.match(page, /game\.place \? <PitchVenueDirections placeId=\{game\.place\.id\} \/> : null/);
  assert.ok(page.indexOf("<PitchVenueDirections") < page.indexOf("<TeamGameTacticsPanel"));
});

test("OSM maps share one renderer across Places, Pitch and Ride", () => {
  const index = source("packages/frontend/src/index.ts");
  assert.match(index, /maps\/osm-raster-map\.css/);
  assert.ok(!source("packages/frontend/src/rides/RidesPage.tsx").includes("PlaceLocationMap"));
  assert.ok(!source("packages/frontend/src/rides/rides.css").includes("maplibre"));
  assert.match(
    source("packages/frontend/src/rides/RideOfferDetailPage.tsx"),
    /RideOfferLocationMap/,
  );
  assert.match(
    source("packages/frontend/src/rides/RideOfferLocationMap.tsx"),
    /DeferredOsmRasterMap/,
  );
  const style = source("packages/frontend/src/maps/osm-raster-style.ts");
  const renderer = source("packages/frontend/src/maps/OsmRasterMap.tsx");
  const deferred = source("packages/frontend/src/maps/DeferredOsmRasterMap.tsx");
  const mapCss = source("packages/frontend/src/maps/osm-raster-map.css");
  assert.match(style, /https:\/\/tile\.openstreetmap\.org\/\{z\}\/\{x\}\/\{y\}\.png/);
  assert.match(style, /attribution:/);
  // The credit is our own line under each map box, so MapLibre draws none inside it.
  assert.match(style, /attributionControl: false/);
  assert.match(deferred, /<\/div>\s*(\{\/\*.*?\*\/\}\s*)?\{[^}]*<OsmCredit \/>/s);
  assert.match(mapCss, /\.osm-map-canvas\s*\{[^}]*height:\s*clamp\(280px,\s*42vw,\s*440px\)/s);
  // The renderer is loaded lazily from many pages, so it must bring its own sizing stylesheet.
  assert.match(renderer, /import "\.\/osm-raster-map\.css";/);
  assert.doesNotMatch(mapCss, /\.osm-map-canvas-wrap \.maplibregl-map\s*\{[^}]*height:\s*100%/s);
  assert.match(style, /setWorkerUrl\(workerUrl\)/);
  assert.doesNotMatch(renderer, /setWorkerUrl/);
  assert.match(renderer, /scrollZoom:\s*false/);
  const picker = source("packages/frontend/src/maps/OsmLocationPicker.tsx");
  assert.match(renderer, /observeOsmMapFailure\(map, failMap\)/);
  assert.match(picker, /observeOsmMapFailure\(activeMap,/);
  assert.match(renderer, /keyboard\.disableRotation\(\)/);
  assert.match(renderer, /touchZoomRotate\.disableRotation\(\)/);
  assert.match(renderer, /map\.remove\(\)/);
  assert.match(deferred, /rootMargin:\s*"300px"/);
  assert.match(deferred, /Interactive map unavailable\. Use View on map for directions\./);
});

test("shared OSM renderer keeps one map instance for coordinate and route updates", () => {
  const renderer = source("packages/frontend/src/maps/OsmRasterMap.tsx");
  assert.match(renderer, /const routeMode = Boolean\(routeGeometry\)/);
  // Any route (the lite expanded view and the full view alike) is drawn without background tiles.
  assert.match(renderer, /const tileFree = routeMode \|\| props\.tileFree === true/);
  assert.match(
    source("packages/frontend/src/maps/DrivingJourney.tsx"),
    /routeGeometry=\{route\.geometry\}/,
  );
  assert.match(renderer, /\}, \[routeMode, tileFree, retryKey, props\.markerSrc\]\)/);
  assert.match(renderer, /Retry map/);
  assert.match(renderer, /marker\.setLngLat\(\[longitude, latitude\]\)/);
  assert.match(renderer, /GeoJSONSource\)\.setData\(/);
  assert.match(renderer, /activeMap\.fitBounds\(/);
});
