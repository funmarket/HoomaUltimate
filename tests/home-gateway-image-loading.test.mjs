import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const gatewayCard = await readFile(
  new URL("../packages/ui/src/home/HomeGatewayCard.tsx", import.meta.url),
  "utf8",
);
const gatewayGrid = await readFile(
  new URL("../packages/ui/src/home/HomeGatewayGrid.tsx", import.meta.url),
  "utf8",
);
const gatewaySprite = await readFile(
  new URL("../apps/web/public/home-gateways/home-gateways.svg", import.meta.url),
  "utf8",
);
const gateways = await readFile(
  new URL("../packages/ui/src/home/home-gateways.ts", import.meta.url),
  "utf8",
);
const homePage = await readFile(
  new URL("../apps/web/src/home/HomePage.tsx", import.meta.url),
  "utf8",
);

const pageBannerCss = await readFile(
  new URL("../packages/frontend/src/page-banner/page-banner.css", import.meta.url),
  "utf8",
);

test("homepage gateway uses SVG illustrations while managed PageBanner owns top media", () => {
  assert.match(gatewayCard, /\/home-gateways\/home-gateways\.svg/);
  assert.doesNotMatch(gatewayCard, /<img\b/);
  assert.doesNotMatch(gateways, /artwork:|home-gateways\//);
  assert.match(homePage, /placementId="HOME_TOP"/);
  assert.doesNotMatch(homePage, /fallback=\{/);
});
test("gateway artwork is one shared sprite with dark and light symbols and no inline geometry", () => {
  for (const id of ["hooma", "teams", "pitch", "places", "ride", "requests", "frame", "divider"])
    for (const theme of ["dark", "light"])
      assert.match(gatewaySprite, new RegExp(`id="hg-${id}-${theme}"`));
  assert.doesNotMatch(gatewayCard, /<path\b/);
  assert.doesNotMatch(gatewayGrid, /<path\b|radial-gradient|box-shadow|::after/);
  assert.doesNotMatch(gatewaySprite, /<a\b|<text\b/);
});
test("HOME_TOP no longer renders a native Match Day hero or substitutes its Play navigation", () => {
  assert.match(homePage, /placementId="HOME_TOP"/);
  assert.doesNotMatch(homePage, /home-hero\/matchday\.webp/);
  assert.doesNotMatch(homePage, /page-banner__fallback-link--home/);
  assert.doesNotMatch(homePage, /hooma-web-production\.up\.railway\.app/);
  assert.match(homePage, /<HomeGateway\b/);
});
test("homepage gateway contract is a phone-first three by two grid", () => {
  assert.match(gatewayGrid, /grid-template-columns:\s*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.doesNotMatch(gatewayGrid, /repeat\(4, minmax\(0, 1fr\)\)/);
  assert.match(gatewayGrid, /min-width:\s*0/);

  const expectedOrder = [
    'id: "hooma"',
    'id: "teams"',
    'id: "pitch"',
    'id: "spots"',
    'id: "ride"',
    'id: "requests"',
  ];
  let cursor = -1;
  for (const marker of expectedOrder) {
    const next = gateways.indexOf(marker);
    assert.ok(next > cursor, `${marker} must stay in the governed 3x2 order`);
    cursor = next;
  }

  assert.match(gateways, /label: "Pitch"[\s\S]*?href: "\/pitch"/);
  assert.match(gateways, /label: "Places"[\s\S]*?href: "\/places"/);
  assert.match(gateways, /label: "Drive"[\s\S]*?href: "\/rides"/);
  assert.match(gateways, /label: "Requests"[\s\S]*?href: "\/requests"/);
  assert.equal((gateways.match(/\bid:\s*"/g) ?? []).length, 6);
  assert.doesNotMatch(gateways, /id: "gamers"/);
  assert.doesNotMatch(gateways, /id: "ultras"/);
  assert.doesNotMatch(gateways, /id: "fundme"/);
});

test("Home managed banner has no second decorative frame or outline", () => {
  assert.doesNotMatch(pageBannerCss, /\.page-banner--home\s*\{/);
  assert.match(pageBannerCss, /\.page-banner__frame\s*\{/);
});
