import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import athletesEnglish from "../packages/ui/src/i18n/catalogs/en/athletes.ts";
import {
  SHELL_PRESENTATION,
  shellPresentationForPath,
} from "../apps/web/src/app/shell/page-presentation.js";

const shell = readFileSync("apps/web/src/app/shell/HoomaShell.tsx", "utf8");
const shellCss = readFileSync("apps/web/src/styles.css", "utf8");
const athletesPage = readFileSync("packages/frontend/src/athletes/AthletesPages.tsx", "utf8");
const athletesCss = readFileSync("packages/frontend/src/athletes/athletes.css", "utf8");
const navCss = readFileSync("packages/frontend/src/athletes/athletes-hub-nav.css", "utf8");
const athletesTabs = readFileSync("packages/frontend/src/athletes/AthletesHubTabs.tsx", "utf8");
const bannerCss = readFileSync("packages/frontend/src/page-banner/page-banner.css", "utf8");

test("banner-first directory routes select MEDIA_FIRST, ordinary details and forms stay STANDARD", () => {
  for (const path of [
    "/",
    "/telegram",
    "/play",
    "/watch",
    "/hooma",
    "/athletes",
    "/teams",
    "/pitch",
    "/places",
    "/requests",
    "/requests/fundme",
    "/requests/donations",
    "/athletes/gear-up",
    "/athletes/venues",
    "/arena",
    "/arena/challenges",
    "/arena/catalogue",
    "/arena/training",
    "/arena/ranks",
    "/arena/challenges/challenge-1",
    "/arena/catalogue/push-ups",
    "/arena/training/session-1",
  ]) {
    assert.equal(shellPresentationForPath(path), SHELL_PRESENTATION.MEDIA_FIRST, path);
    if (path !== "/")
      assert.equal(shellPresentationForPath(path + "/"), SHELL_PRESENTATION.MEDIA_FIRST, path);
  }
  for (const path of [
    "/events/new",
    "/events/event-1",
    "/pitch/new",
    "/pitch/place-1",
    "/places/place-1",
    "/requests/new",
    "/requests/request-1",
    "/requests/fundme/fundraiser-1",
    "/requests/donations/donation-1",
    "/teams/new",
    "/teams/team-1",
    "/athletes/gear-up/add-store",
    "/arena/live/challenge-1",
    "/arena/unknown",
    "/settings",
  ])
    assert.equal(shellPresentationForPath(path), SHELL_PRESENTATION.STANDARD, path);
  assert.equal(shellPresentationForPath("/athletes/new"), SHELL_PRESENTATION.STANDARD);
  assert.equal(shellPresentationForPath("/athletes/community-1"), SHELL_PRESENTATION.STANDARD);
  assert.equal(shellPresentationForPath("/athletes"), SHELL_PRESENTATION.MEDIA_FIRST);
  assert.equal(shellPresentationForPath("/athletes/"), SHELL_PRESENTATION.MEDIA_FIRST);

  assert.equal(
    shellPresentationForPath("/arena/athletes/athlete-1"),
    SHELL_PRESENTATION.CHROME_FREE,
  );

  assert.match(shell, /shellPresentationForPath\(location\.pathname\)/);
  assert.match(shell, /foundation-shell--\$\{shellPresentation\}/);
  assert.match(shellCss, /\.foundation-shell\s*\{[\s\S]*?gap:\s*32px/);
  assert.match(
    shellCss,
    /\.foundation-shell--media-first:has\(> \.hooma-topbar \+ \.shell-content\)\s*\{[\s\S]*?row-gap:\s*0/,
  );
  assert.match(
    shellCss,
    /\.foundation-shell--media-first:has\(> \.hooma-topbar \+ \.shell-content\)\s*\{[\s\S]*?align-content:\s*start/,
  );
  assert.doesNotMatch(shellCss, /pathname|data-path|\[href[*^$|~]?=/);
});

test("Athletes hub orders PageBanner, title, tabs, then the open tab, with no CTA in the banner", () => {
  const hub = athletesPage.slice(
    athletesPage.indexOf("export function AthletesPage"),
    athletesPage.indexOf("export function CreateAthletesPage"),
  );
  const bannerStart = hub.indexOf("<PageBanner");
  const titleStart = hub.indexOf("<AthletesHubTitle");
  const tabsStart = hub.indexOf("<AthletesHubTabs");
  const createStart = hub.indexOf('className="athletes-actions athletes-hub-create"');

  assert.ok(bannerStart >= 0);
  assert.ok(titleStart > bannerStart);
  assert.ok(tabsStart > titleStart);
  assert.ok(createStart > tabsStart);

  const bannerMarkup = hub.slice(bannerStart, titleStart);
  assert.ok(bannerMarkup.includes('placementId="ATHLETES_TOP"'));
  assert.equal(bannerMarkup.includes("fallback={"), false);
  assert.equal(bannerMarkup.includes("pageBannerFallbackUrl"), false);
  assert.equal(bannerMarkup.includes("page-banner__semantic-title--athletes"), false);
  assert.equal(bannerMarkup.includes("Create community"), false);
  assert.equal(bannerMarkup.includes("onCreateCommunity"), false);
  assert.equal(bannerMarkup.includes("athletes-hub-create"), false);

  assert.equal(hub.includes(".heroDelivery("), false);
  assert.ok(hub.includes("<AthletesHubTabs active={activeView} />"));
  assert.ok(hub.includes('activeView === "athletes"'));
  assert.ok(hub.includes('activeView === "communities"'));
});

test("Athletes managed image uses shared full-frame geometry, with independent CTA and tabs", () => {
  assert.equal(bannerCss.includes("aspect-ratio: 18 / 13;"), false);
  assert.ok(bannerCss.includes("height: auto;"));
  assert.ok(bannerCss.includes("object-fit: contain;"));
  assert.equal(bannerCss.includes("aspect-ratio: 3 / 1;"), false);
  assert.equal(athletesCss.includes(".page-banner__fallback--athletes"), false);
  assert.equal(athletesCss.includes(".athletes-hero--hub"), false);
  assert.ok(athletesCss.includes(".athletes-hub-create {"));
  const createStart = athletesCss.indexOf(".athletes-hub-create {");
  const createEnd = athletesCss.indexOf("}", createStart);
  const createRule = athletesCss.slice(createStart, createEnd + 1);
  assert.equal(createRule.includes("margin-top: -"), false);
  assert.equal(createRule.includes("z-index"), false);
  assert.match(athletesTabs, /\{t\("communities"\)\}/);
  assert.equal(athletesEnglish.communities, "Communities");
  assert.deepEqual(
    [...athletesTabs.matchAll(/\bto="([^"]+)"/g)].map((match) => match[1]),
    [
      "/athletes?tab=athletes",
      "/athletes/venues",
      "/athletes?tab=communities",
      "/athletes/gear-up",
    ],
  );
  assert.match(navCss, /\.athletes-view-tabs\s*\{[^}]*display: flex/);
  assert.match(navCss, /\.athletes-view-tab\s*\{[^}]*white-space: nowrap/);
  assert.match(navCss, /\.athletes-view-tab__stack > span\s*\{[^}]*display: block/);
  assert.match(navCss, /\.athletes-view-tab\s*\{[^}]*min-block-size: 48px/);
  assert.match(navCss, /\.athletes-view-tab\.is-active\s*\{[^}]*background: #d81b2b/);
});

test("the Athletes hub without a tab opens Venues & Classes, after legacy Requests", () => {
  const router = readFileSync("apps/web/src/app/router/HoomaRouter.tsx", "utf8");
  const requests = router.indexOf('return <Navigate to="/requests" replace />');
  const venues = router.indexOf(
    'if (!searchParams.get("tab")) return <Navigate to="/athletes/venues" replace />',
  );
  assert.ok(requests > 0 && venues > requests);
});
