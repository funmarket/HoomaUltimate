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
    "packages/frontend/src/rides/home/RideHomeFeeds.tsx",
    "packages/frontend/src/rides/RideCompensationBadge.tsx",
    "packages/frontend/src/rides/RideIcons.tsx",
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

test("Ride displays managed RIDE_TOP only, with no retired ON MY WAY hero image", () => {
  const gateway = source("packages/frontend/src/rides/RideGatewayPage.tsx");
  const css = source("packages/frontend/src/rides/rides.css");
  const shared = source("packages/frontend/src/page-banner/page-banner.css");
  assert.match(gateway, /placementId="RIDE_TOP"/);
  assert.doesNotMatch(gateway, /src="\/rides\/on-my-way-banner\.png"/);
  assert.doesNotMatch(gateway, /page-banner__fallback/);
  assert.doesNotMatch(css, /page-banner__fallback/);
  assert.doesNotMatch(shared, /aspect-ratio:\s*18 \/ 13/);
  assert.match(shared, /height:\s*auto/);
  assert.doesNotMatch(css, /\.page-banner--ride\s*\{/);
  assert.match(shared, /object-fit:\s*contain/);
  assert.match(css, /--ride-sky-silver:\s*var\(--hooma-palette-info\)/);
});

test("the Drive home leads with the question, My Rides, the live Ride and Where to", () => {
  const head = source("packages/frontend/src/rides/home/RideHomeHeader.tsx");
  const order = [
    't("whereGoing")',
    'to="/rides/mine"',
    "<ActiveRideRow",
    'className="ride-where-to"',
  ];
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

test("the Drive home shows six shortcuts in the approved order with shared icons", () => {
  const sources = rideSources();
  const grid = source("packages/frontend/src/rides/RideFeatureGrid.tsx");
  const ids = [...grid.matchAll(/\n\s+id: "([a-z]+)",/g)].map((match) => match[1]);
  assert.deepEqual(ids, ["matchday", "seat", "request", "places", "pickmeup", "onmyway"]);
  for (const icon of [
    "FootballIcon",
    "CarIcon",
    "HandRaiseIcon",
    "PinIcon",
    "CrosshairIcon",
    "NavigationIcon",
  ]) {
    assert.match(grid, new RegExp(`<${icon} />`));
  }
  assert.doesNotMatch(grid, /rideIconAsset|Split Gas|Offer Ride Services|ANYWHERE RIDE/);
  assert.doesNotMatch(sources, /⌂|▰|🔒/);
});

test("Drive feeds keep offers, requests, their full lists and honest empty states", () => {
  const feeds = source("packages/frontend/src/rides/home/RideHomeFeeds.tsx");
  const gateway = source("packages/frontend/src/rides/RideGatewayPage.tsx");
  assert.match(feeds, /href=\{`\/rides\/offers\$\{scopedQuery\}`\}/);
  assert.match(feeds, /href=\{`\/rides\/requests\$\{scopedQuery\}`\}/);
  assert.match(feeds, /t\("noOffers"\)/);
  assert.match(feeds, /t\("noRequests"\)/);
  assert.match(gateway, /photoUrl=\{api\.offerPhotoUrl\}/);
  assert.match(gateway, /t\("activityUnavailable"\)/);
  assert.equal(rideEnglish.leavingSoon, "Leaving soon");
  assert.equal(rideEnglish.seatsWanted, "Looking for a seat");
});

test("Drive home styling: one stylesheet, palette roles only, phone targets and focus", () => {
  const home = source("packages/frontend/src/rides/home/ride-home.css");
  const shared = source("packages/frontend/src/rides/rides.css");
  assert.doesNotMatch(shared, /\.ride-(feature|share-|trip|home-panel|where-to)/);
  assert.doesNotMatch(home, /#[0-9a-f]{3,8}\b|rgba?\(|!important|data-theme|data-appearance/i);
  assert.match(cssRule(home, ".ride-where-to"), /min-height:\s*56px/);
  assert.match(home, /min-height:\s*48px/);
  assert.match(home, /:focus-visible/);
  assert.match(cssRule(home, ".ride-feature-grid"), /repeat\(6, minmax\(0, 1fr\)\)/);
});

test("Ride forms stay on the Play form surface", () => {
  for (const page of ["RideOfferCreatePage", "RideRequestCreatePage"]) {
    assert.match(
      source(`packages/frontend/src/rides/${page}.tsx`),
      /<form className="play-form play-form--page" onSubmit=\{submit\}>/,
    );
  }
});
