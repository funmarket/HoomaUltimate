import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const ride = (file) => source(`packages/frontend/src/rides/${file}`);

test("Ride displays one managed RIDE_TOP banner and never restores the retired hero or action strip", () => {
  const gateway = ride("RideGatewayPage.tsx");
  const css = ride("rides.css");
  const media = source("packages/frontend/src/page-banner/page-banner.css");
  assert.equal([...gateway.matchAll(/placementId="RIDE_TOP"/g)].length, 1);
  assert.doesNotMatch(
    gateway + css + ride("ride-page-banner-actions.css"),
    /on-my-way-banner|page-banner__fallback|RidePageBannerActions|ride-banner-action|ride-gateway-card|ride-privacy-chip/,
  );
  assert.match(media, /height:\s*auto/);
  assert.match(media, /object-fit:\s*contain/);
  assert.match(gateway, /Ride together\./);
  assert.match(gateway, /Less awkward\. More Cribbit\./);
  assert.equal([...gateway.matchAll(/to="\/rides\/mine"/g)].length, 1);
});

test("Ride uses all seven product entries, approved icon slots and approved shared geometry", () => {
  const hub = ride("RideFeatureGrid.tsx");
  const css = ride("ride-hub.css");
  const copy = ride("ride-product-presentation.ts");
  for (const title of [
    "Match Day Ride",
    "HOOMA Ride",
    "On My Way",
    "Split Gas",
    "Request a Ride",
    "Pick Me Up",
    "Offer Ride Services",
  ]) {
    assert.ok(copy.includes(`title: "${title}"`), title);
  }
  assert.match(hub, /<RideProductIcon product=\{product\}/);
  assert.match(ride("RideProductIcon.tsx"), /data-ride-icon-slot=\{product\}/);
  assert.doesNotMatch(hub, /<img|pictographic|\.svg|\p{Extended_Pictographic}/u);
  assert.match(hub, /disabled/);
  assert.match(css, /grid-template-columns:\s*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /border-radius:\s*var\(--hooma-ui-radius-card\)/);
  assert.match(css, /min-block-size:\s*var\(--hooma-ui-touch-target\)/);
  assert.match(css, /:focus-visible/);
  assert.doesNotMatch(css, /data-theme|data-appearance|#[0-9a-f]{3,8}\b/i);
});

test("Ride keeps legacy typography and only the history raster art used by My Rides", () => {
  const icons = ride("RideIcons.tsx");
  const css = ride("rides.css");
  const main = source("apps/web/src/main.tsx");
  const history = ride("RideMinePage.tsx");
  assert.equal([...history.matchAll(/<RideHistoryIcon \/>/g)].length, 3);
  assert.match(icons, /srcSet=\{rideHistoryArtwork\.srcSet\}/);
  assert.deepEqual(
    readdirSync(new URL("../apps/web/public/rides/icons/", import.meta.url)).sort(),
    ["my-rides-160.webp", "my-rides-256.webp"],
  );
  assert.deepEqual(readdirSync(new URL("../apps/web/public/rides/", import.meta.url)), ["icons"]);
  assert.match(icons, /decoding="async"/);
  assert.match(main, /@fontsource\/pridi\/500\.css/);
  assert.match(main, /@fontsource\/pridi\/600\.css/);
  assert.match(css, /\.ride-recent-card__media img \{[\s\S]*object-fit:\s*contain/);
});
