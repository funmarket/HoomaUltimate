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
const gatewayIcons = await readFile(
  new URL("../packages/ui/src/home/HomeGatewayIcons.tsx", import.meta.url),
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
  assert.match(gatewayCard, /<HomeGatewayIcon id=\{item\.id\}/);
  assert.doesNotMatch(gatewayCard, /<img\b/);
  assert.doesNotMatch(gateways, /artwork:|home-gateways\//);
  assert.match(homePage, /placementId="HOME_TOP"/);
  assert.doesNotMatch(homePage, /fallback=\{/);
});
test("Teams keeps one approved geometry and changes only its theme finish", () => {
  assert.doesNotMatch(gatewayIcons, /DarkTeamsArtwork/);
  assert.match(gatewayIcons, /className="home-gateway-icon--teams"[\s\S]*?d=\{icon\.light\}/);
  assert.match(gatewayIcons, /<linearGradient id=\{teamsGradientId\}/);
  assert.match(
    gatewayGrid,
    /home-gateway-icon--teams\s*\{\s*fill:\s*currentColor;\s*stroke:\s*none;/,
  );
});
test("dark gateway frames use one border and avoid layered pseudo-element framing", () => {
  assert.doesNotMatch(gatewayGrid, /home-gateway-card::before\s*\{/);
  assert.match(gatewayGrid, /border-block-start-color:\s*#dfbc7d/);
  assert.doesNotMatch(gatewayGrid, /border-box;/);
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
  assert.match(gateways, /label: "Ride"[\s\S]*?href: "\/rides"/);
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
