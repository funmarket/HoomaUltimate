import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import rideEnglish from "../packages/ui/src/i18n/catalogs/en/ride.ts";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const rideSources = () =>
  [
    "packages/frontend/src/rides/RideGatewayPage.tsx",
    "packages/frontend/src/rides/RideFeatureGrid.tsx",
    "packages/frontend/src/rides/home/RideHomeHeader.tsx",
    "packages/frontend/src/rides/home/PastRides.tsx",
    "packages/frontend/src/rides/home/RideHomeFeeds.tsx",
    "packages/frontend/src/rides/RideCompensationBadge.tsx",
  ]
    .map(source)
    .join("\n");

function cssRule(css, selector) {
  const marker = `${selector} {`;
  const start = css.indexOf(marker);
  if (start < 0) return "";
  const bodyStart = start + marker.length;
  const bodyEnd = css.indexOf("\n}", bodyStart);
  return bodyEnd < 0 ? "" : css.slice(bodyStart, bodyEnd);
}

test("the Drive home shows its road banner once, between the services and the feeds", () => {
  const gateway = source("packages/frontend/src/rides/RideGatewayPage.tsx");
  const css = source("packages/frontend/src/rides/rides.css");
  assert.doesNotMatch(gateway, /PageBanner|RIDE_TOP/);
  assert.doesNotMatch(css, /page-banner/);
  const order = [
    "<RideHomeHeader",
    "<RideFeatureGrid",
    'className="ride-banner"',
    "<RideHomeFeeds",
  ];
  const positions = order.map((part) => gateway.indexOf(part));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(
    positions,
    [...positions].sort((a, b) => a - b),
  );
});

test("the Drive home leads with the question, My Rides, Where to and the past routes", () => {
  const head = source("packages/frontend/src/rides/home/RideHomeHeader.tsx");
  const order = ['t("whereGoing")', 'to="/rides/mine"', 'className="ride-where-to"', "<PastRides"];
  const positions = order.map((part) => head.indexOf(part));
  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual(
    positions,
    [...positions].sort((a, b) => a - b),
  );
  assert.match(head, /to=\{`\/rides\/request\$\{contextQuery\(context\)\}`\}/);
  assert.equal(rideEnglish.whereGoing, "Where are you going?");
  assert.equal(rideEnglish.whereTo, "Where to?");
});

test("the Drive home shows five shortcuts in the approved order with line icons", () => {
  const sources = rideSources();
  const grid = source("packages/frontend/src/rides/RideFeatureGrid.tsx");
  const ids = [...grid.matchAll(/\n\s+id: "([a-z]+)",/g)].map((match) => match[1]);
  assert.deepEqual(ids, ["matchday", "seat", "request", "places", "pickmeup"]);
  for (const icon of ["StadiumIcon", "SedanIcon", "Hand", "MapPin", "TargetIcon"]) {
    assert.match(grid, new RegExp(`<${icon} />`));
  }
  assert.doesNotMatch(grid, /rideIconAsset|Split Gas|Offer Ride Services|On My Way|ANYWHERE RIDE/);
  assert.doesNotMatch(sources, /⌂|▰|🔒/);
});

test("Drive feeds keep offers, requests, their full lists and honest empty states", () => {
  const feeds = source("packages/frontend/src/rides/home/RideHomeFeeds.tsx");
  assert.match(feeds, /to=\{`\/rides\/\$\{feed\}\$\{contextQuery\(context\)\}`\}/);
  assert.match(feeds, /useState<Feed>\("offers"\)/, "Leaving soon opens first");
  assert.match(feeds, /t\("noOffers"\)/);
  assert.match(feeds, /t\("noPublicRequests"\)/);
  assert.match(feeds, /t\("activityUnavailable"\)/);
  assert.equal(rideEnglish.leavingSoon, "Leaving soon");
  assert.equal(rideEnglish.seatsWanted, "Looking for a seat");
});

test("Drive home styling: one stylesheet, palette roles only, phone targets and focus", () => {
  const home = source("packages/frontend/src/rides/home/ride-home.css");
  const tripCard = source("packages/frontend/src/rides/card/ride-trip-card.css");
  const shared = source("packages/frontend/src/rides/rides.css");
  assert.doesNotMatch(home, /\.ride-trip-card/);
  assert.doesNotMatch(tripCard, /#[0-9a-f]{3,8}\b|rgba?\(|!important|data-theme|data-appearance/i);
  assert.doesNotMatch(shared, /\.ride-(feature|share-|trip|home-panel|where-to)/);
  assert.doesNotMatch(home, /#[0-9a-f]{3,8}\b|rgba?\(|!important|data-theme|data-appearance/i);
  assert.match(cssRule(home, ".ride-where-to"), /min-height:\s*48px/);
  assert.match(cssRule(home, ".ride-past"), /overflow-x:\s*auto/);
  assert.match(home, /:focus-visible/);
  assert.match(cssRule(home, ".ride-feature-grid"), /repeat\(2, minmax\(0, 1fr\)\)/);
});

test("Ride forms stay on the Play form surface", () => {
  for (const page of ["RideOfferCreatePage", "RideRequestCreatePage"]) {
    assert.match(
      source(`packages/frontend/src/rides/${page}.tsx`),
      /<form className="play-form play-form--page" onSubmit=\{submit\}>/,
    );
  }
});
