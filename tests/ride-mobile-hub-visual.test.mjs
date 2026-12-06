import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const rideSources = () =>
  [
    "packages/frontend/src/rides/RideGatewayPage.tsx",
    "packages/frontend/src/rides/RideFeatureGrid.tsx",
    "packages/frontend/src/rides/RideCompensationBadge.tsx",
    "packages/frontend/src/rides/RideIcons.tsx",
  ]
    .map(source)
    .join("\n");

function cssRule(css, selector) {
  const marker = `\n${selector} {`;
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
  assert.match(gateway, /Going somewhere solo\? Why\?/);
  assert.match(gateway, /See who's on your route/);
  assert.match(css, /--ride-gold:\s*var\(--app-gold\)/);
  assert.match(css, /--ride-sky-silver:\s*var\(--hooma-palette-info\)/);
  assert.doesNotMatch(css, /color:\s*var\(--ride-gold\) !important/);
});
test("Ride PageBanner actions keep approved IA and phone-first button layout", () => {
  const gateway = source("packages/frontend/src/rides/RideGatewayPage.tsx");
  const css = source("packages/frontend/src/rides/rides.css");
  const webMain = source("apps/web/src/main.tsx");
  const webPackage = source("apps/web/package.json");

  assert.doesNotMatch(gateway, /ride-banner-action--wide/);
  assert.match(gateway, /Browse Offers/);
  assert.match(gateway, /My Rides/);
  assert.match(gateway, /href="\/rides\/mine"/);
  const actionsSource = gateway.slice(
    gateway.indexOf("function RidePageBannerActions"),
    gateway.indexOf("function RideRecentOffers"),
  );
  const actionCss = source("packages/frontend/src/rides/ride-page-banner-actions.css");
  assert.equal(
    [...actionsSource.matchAll(/className="hooma-outline-control ride-banner-action/g)].length,
    2,
  );
  assert.doesNotMatch(actionsSource, /ride-button--primary/);
  assert.doesNotMatch(css + actionCss, /data-theme|data-appearance/);
  assert.doesNotMatch(
    cssRule(actionCss, ".page-banner__actions--ride .ride-banner-action"),
    /background|color|border-color/,
  );
  assert.doesNotMatch(gateway, /Find a seat|See seats|I've got a seat/);
  // Top quick actions are text-only; illustrated icons belong to the shortcut grid.
  assert.doesNotMatch(actionsSource, /<Ride\w+Icon/);
  assert.match(gateway, /RideCarPlusIcon/);
  assert.doesNotMatch(gateway, /RideLockIcon/);
  const icons = source("packages/frontend/src/rides/RideIcons.tsx");
  assert.match(icons, /requestAction: rideIconAsset\("request-action"\)/);
  assert.match(icons, /browseOffers: rideIconAsset\("browse-offers"\)/);
  assert.match(icons, /offerSeats: rideIconAsset\("offer-seats"\)/);
  assert.match(icons, /privacy: rideIconAsset\("privacy-lock"\)/);
  assert.match(icons, /RIDE_EXACT_ICON_ASSETS/);
  assert.match(icons, /srcSet=\{asset\.srcSet\}/);
  assert.match(icons, /decoding="async"/);
  assert.doesNotMatch(gateway, /⌖|●●●|🔒/);

  const actions = cssRule(css, ".page-banner__actions--ride");
  assert.match(actions, /grid-template-columns:\s*1fr 1fr/);
  assert.doesNotMatch(css, /ride-banner-action--wide/);
  assert.match(css, /min-height:\s*52px/);
  assert.match(css, /\.ride-button img/);
  const button = cssRule(css, ".ride-button");
  assert.match(webMain, /@fontsource\/pridi\/500\.css/);
  assert.match(webMain, /@fontsource\/pridi\/600\.css/);
  assert.match(webPackage, /"@fontsource\/pridi"/);
  assert.match(button, /font-family:\s*var\(--ride-pridi\)/);
  assert.match(button, /font-weight:\s*600/);
  assert.doesNotMatch(button, /font-weight:\s*850/);
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(css, /background:\s*var\(--app-accent\);\s*\n\s*color:\s*#111/);
});

test("Ride hub has five shortcut cards in the approved order and compact real-data sections", () => {
  const gateway = rideSources();
  const css = source("packages/frontend/src/rides/rides.css");
  const grid = source("packages/frontend/src/rides/RideFeatureGrid.tsx");

  const order = ["matchday", "places", "pickmeup", "offer", "onmyway"];
  const positions = order.map((id) => grid.indexOf(`id: "${id}"`));
  assert.ok(
    positions.every((position) => position >= 0),
    "all five cards exist",
  );
  assert.deepEqual(
    positions,
    [...positions].sort((a, b) => a - b),
    "cards follow the approved row-major order",
  );
  assert.doesNotMatch(grid, /ANYWHERE RIDE/);
  assert.equal(grid.match(/^      title: /gm)?.length, 5, "exactly five cards");
  assert.doesNotMatch(grid, /title: "(Request a Ride|Split Gas|Offer Ride Services)"/);
  assert.match(css, /\.ride-feature-card--matchday\s*\{[^}]*grid-column:\s*1 \/ -1;/);

  // Live shortcuts link into existing canonical workflows only.
  assert.match(grid, /href: "\/rides\/request\?context=MATCHDAY&shortcut=match-day"/);
  assert.match(grid, /href: `\/rides\/offers\/new\$\{scopedQuery\}`/);
  // On My Way is the only GENERAL offer preset on the hub.
  assert.match(grid, /href: "\/rides\/offers\/new\?context=GENERAL&shortcut=on-my-way"/);
  assert.match(grid, /href: "\/rides\/request\?context=GENERAL&shortcut=hooma-places"/);
  assert.doesNotMatch(grid, /href: "\/rides\/(matchday|anywhere)"/);

  // Pick Me Up links into the existing Ride request form with its current-location shortcut.
  assert.match(grid, /shortcut=pick-me-up/);
  assert.match(grid, /Coming soon/);

  // Match Day uses the CC0 stadium SVG without a separate icon surface or a wrapping title.
  const stadium = source("packages/frontend/src/rides/RideMatchdayStadiumIcon.tsx");
  assert.match(stadium, /Travis Yunis.*CC0/);
  assert.match(stadium, /<svg viewBox="2 13 96 78" fill="currentColor"/);
  assert.match(grid, /icon: <RideMatchdayStadiumIcon \/>/);
  assert.match(grid, /Match Day <span className="ride-matchday-ride-word">Ride<\/span>/);
  assert.match(
    cssRule(css, ".ride-feature-card--matchday .ride-feature-card__title"),
    /white-space:\s*nowrap/,
  );
  assert.doesNotMatch(
    cssRule(css, ".ride-feature-card--matchday .ride-feature-card__icon"),
    /background|border|box-shadow/,
  );
  assert.doesNotMatch(grid, /FootballIcon/);
  for (const icon of ["PinIcon", "SeatIcon", "NavigationIcon", "CrosshairIcon"]) {
    assert.match(grid, new RegExp(`<${icon} />`));
  }
  assert.doesNotMatch(grid, /rideIconAsset|RideStadiumIcon|RideMapPinPlusIcon|RideCarPlusIcon/);
  assert.doesNotMatch(gateway, /⌂|▰|🔒/);
  assert.match(gateway, /RideCompensationBadge/);
  assert.match(gateway, /photoUrl\(offer\.id\)/);
  assert.match(gateway, /Ride activity unavailable\. Try again shortly\./);
  assert.match(gateway, /No public Ride offers are available yet\./);
  assert.match(gateway, /No public Ride requests yet\./);

  for (const subtitle of [
    "To the Game",
    "Your local spots",
    "I need a lift",
    "Room for one more?",
    "Going that way?",
  ]) {
    assert.ok(grid.includes(`copy: "${subtitle}"`), `approved card copy: ${subtitle}`);
  }
  assert.match(
    grid,
    /ride-feature-card__icon[\s\S]*?ride-feature-card__text[\s\S]*?ride-feature-card__title[\s\S]*?ride-feature-card__copy/,
  );
  assert.match(cssRule(css, ".ride-feature-card"), /align-items:\s*center/);
  assert.match(
    cssRule(css, ".ride-feature-card"),
    /grid-template-columns:\s*minmax\(var\(--ride-card-icon-size\), 1fr\)\s+minmax\(0, max-content\)\s+minmax\(var\(--ride-card-icon-size\), 1fr\)/,
  );
  assert.match(cssRule(css, ".ride-feature-card__icon"), /justify-self:\s*end/);

  assert.match(cssRule(css, ".ride-feature-card__text"), /text-align:\s*center/);

  const gridCss = cssRule(css, ".ride-feature-grid");
  const featureTitle = cssRule(css, ".ride-feature-card__title");
  const featureCopy = cssRule(css, ".ride-feature-card__copy");
  assert.match(gridCss, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(featureTitle, /color:\s*var\(--ride-text-strong\)/);
  assert.doesNotMatch(featureCopy, /color:\s*var\(--ride-lime\)/);
  assert.match(cssRule(css, ".ride-feature-card__icon"), /aspect-ratio:\s*1/);
  assert.match(cssRule(css, ".ride-link"), /color:\s*var\(--ride-sky-silver\)/);
  assert.doesNotMatch(cssRule(css, ".ride-link"), /color:\s*var\(--ride-gold\)/);
  assert.match(css, /\.ride-empty-state \{[\s\S]*padding:\s*8px 10px/);
  assert.doesNotMatch(css, /\.ride-feature-card::after/);
  assert.doesNotMatch(css, /radial-gradient\(circle at 78% 20%/);
});

test("Drive shortcut grid keeps two columns at 360px and 320px, and inactive cards never use opacity", () => {
  const css = source("packages/frontend/src/rides/rides.css");
  const narrow = css.slice(css.indexOf("@media (max-width: 360px)"));
  assert.doesNotMatch(
    narrow,
    /\.ride-feature-grid\s*\{[^}]*grid-template-columns:\s*1fr\s*;/,
    "no single-column override for the shortcut grid",
  );
  assert.doesNotMatch(narrow, /\.ride-feature-card__title\s*\{[^}]*font-size/);
  assert.doesNotMatch(cssRule(css, ".ride-feature-card--unavailable"), /opacity/);
  assert.match(source("packages/frontend/src/rides/RideFeatureGrid.tsx"), /aria-disabled="true"/);
});

test("Ride wrappers around inner cards drop the redundant global panel treatment", () => {
  const css = source("packages/frontend/src/rides/rides.css");
  const rule = css.slice(
    css.indexOf(".ride-page :is(.ride-form--sectioned, .ride-home-panel).panel"),
  );
  const body = rule.slice(rule.indexOf("{"), rule.indexOf("}"));
  for (const declaration of [
    /border:\s*0/,
    /border-radius:\s*0/,
    /background:\s*transparent/,
    /box-shadow:\s*none/,
    /padding:\s*0/,
  ]) {
    assert.match(body, declaration);
  }
  assert.doesNotMatch(body, /margin|width|max-width|display/);

  // The structural <form> wrappers remain; only the marker class was added.
  for (const page of ["RideOfferCreatePage", "RideRequestCreatePage"]) {
    assert.match(
      source(`packages/frontend/src/rides/${page}.tsx`),
      /<form className="ride-form ride-form--sectioned panel" onSubmit=\{submit\}>/,
    );
  }
  // Content cards that hold text or rows directly keep their panel treatment.
  assert.doesNotMatch(
    body,
    /ride-created|ride-owner|ride-detail-card|ride-request-preview|ride-state/,
  );
});
