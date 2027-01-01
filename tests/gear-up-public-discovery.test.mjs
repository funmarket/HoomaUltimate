import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

function source(path) {
  return readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
}

test("Gear Up public discovery owns a real frontend route and exported feature boundary", () => {
  for (const path of [
    "packages/frontend/src/gear-up/api.ts",
    "packages/frontend/src/gear-up/GearUpPage.tsx",
    "packages/frontend/src/gear-up/GearUpFilters.tsx",
    "packages/frontend/src/gear-up/GearUpShopCard.tsx",
    "packages/frontend/src/gear-up/gear-up.css",
    "packages/frontend/src/athletes/AthletesHubTabs.tsx",
  ]) {
    assert.equal(existsSync(new URL(`../${path}`, import.meta.url)), true, `${path} must exist`);
  }

  const entry = source("packages/frontend/src/index.ts");
  const router = source("apps/web/src/app/router/HoomaRouter.tsx");
  assert.match(entry, /\.\/gear-up\/gear-up\.css/);
  assert.match(entry, /export \* from "\.\/gear-up\/GearUpPage"/);
  assert.match(router, /GearUpPage/);
  assert.match(router, /path="\/athletes\/gear-up" element=\{<GearUpPage \/>\}/);
  assert.match(
    router,
    /path="\/gear-up" element=\{<Navigate to="\/athletes\/gear-up" replace \/>\}/,
  );
});

test("Athletes owns Gear Up presentation navigation while Watch remains Events and Spots", () => {
  const athletesTabs = source("packages/frontend/src/athletes/AthletesHubTabs.tsx");
  const athletes = source("packages/frontend/src/athletes/AthletesPages.tsx");
  const gearUp = source("packages/frontend/src/gear-up/GearUpPage.tsx");
  const watchNav = source("packages/frontend/src/watch/WatchSectionNavigation.tsx");
  const watch = source("packages/frontend/src/watch/WatchPage.tsx");
  const places = source("packages/frontend/src/places/PlacesPages.tsx");

  assert.match(athletesTabs, /t\("communities"\)/);
  assert.match(
    source("packages/ui/src/i18n/catalogs/en/athletes.ts"),
    /communities: "Communities"/,
  );
  const athletesEnglish = source("packages/ui/src/i18n/catalogs/en/athletes.ts");
  assert.match(athletesTabs, /t\("gearUp"\)/);
  assert.match(athletesEnglish, /gearUp: "Gear Up"/);
  assert.match(athletesTabs, /t\("venuesAndClasses"\)/);
  assert.match(athletesEnglish, /venuesAndClasses: "Venues & Classes"/);
  assert.match(athletesTabs, /to="\/athletes"/);
  assert.match(athletesTabs, /to="\/athletes\/gear-up"/);
  assert.match(athletesTabs, /to="\/athletes\/venues"/);
  assert.doesNotMatch(athletesTabs, /tab=requests/);
  assert.match(athletes, /<AthletesHubTabs active=\{activeView\} \/>/);
  assert.match(gearUp, /<AthletesHubTabs active="gear-up" \/>/);

  for (const [key, fallback] of [
    ["events", "Events"],
    ["spots", "Spots"],
    ["createEvent", "Create Event"],
    ["addPlace", "Add a Place"],
  ]) {
    assert.ok(watchNav.includes(`translateLabel?.("${key}") ?? "${fallback}"`));
  }
  assert.doesNotMatch(watchNav, />\\s*Gear Up\\s*</);
  assert.doesNotMatch(watchNav, /href="\/gear-up"/);
  assert.match(watch, /<WatchSectionNavigation[\s\S]*active="events"/);
  assert.match(places, /<WatchSectionNavigation[\s\S]*active="spots"/);
  assert.doesNotMatch(watch, /aria-disabled="true"/);
  assert.doesNotMatch(watch, /watch-section-action--disabled/);
  assert.doesNotMatch(places, /<nav className="watch-section-actions"/);

  assert.match(watch, /watch-kind-tabs/);
  assert.match(watch, /publicWatch\(\)/);
  assert.match(watch, /kind === "MATCH" \? t\("searchMatches"\) : t\("searchCultural"\)/);
  const english = source("packages/ui/src/i18n/catalogs/en/watch.ts");
  assert.match(english, /searchMatches: "Find matches, teams or venues"/);
  assert.match(english, /searchCultural: "Find cultural events or venues"/);
});

test("Gear Up API maps canonical public filter fields to the real public HTTP surface", () => {
  const api = source("packages/frontend/src/gear-up/api.ts");
  assert.match(api, /\/api\/public\/v1\/gear-up/);
  for (const field of ["q", "source", "offer", "sport", "category", "city", "houma", "limit"]) {
    assert.match(api, new RegExp(`params\\.set\\("${field}"`));
  }
  assert.match(api, /PublicGearUpShop/);
  assert.doesNotMatch(api, /mock|fixture|demo/i);
});

test("Gear Up discovery presents the approved filters and truthful canonical shop cards", () => {
  const page = source("packages/frontend/src/gear-up/GearUpPage.tsx");
  const filters = source("packages/frontend/src/gear-up/GearUpFilters.tsx");
  const card = source("packages/frontend/src/gear-up/GearUpShopCard.tsx");
  const english = source("packages/ui/src/i18n/catalogs/en/athletes.ts");

  assert.match(page, /placementId="GEAR_UP_TOP"/);
  assert.doesNotMatch(page, /Discover shops offering gear and sportswear\./);
  assert.match(page, /gear-up-discovery-mode/);
  assert.match(page, /onClick=\{\(\) => setMode\("stores"\)\}[\s\S]*?t\("stores"\)/);
  assert.match(page, /onClick=\{\(\) => setMode\("products"\)\}[\s\S]*?t\("products"\)/);
  assert.doesNotMatch(page, /aria-disabled="true"/);
  assert.match(page, /t\("noShops"\)/);
  assert.match(english, /noShops: "No shops match these filters yet\."/);
  assert.match(page, /t\("clearFilters"\)/);
  assert.match(english, /clearFilters: "Clear filters"/);
  assert.match(page, /href="\/athletes\/gear-up\/add-store"/);
  assert.doesNotMatch(page, /href="\/places\/new"/);

  for (const [key, label] of [
    ["stores", "Stores"],
    ["products", "Products"],
    ["sportswear", "Sportswear"],
    ["gear", "Gear"],
    ["byOwner", "By Owner"],
    ["city", "City"],
    ["houma", "Houma"],
  ]) {
    assert.ok(english.includes(`${key}: "${label}"`));
    if (key !== "stores" && key !== "products") assert.ok(filters.includes(`t("${key}")`));
  }
  assert.match(filters, /"FanHub"/);
  assert.match(filters, /t\(`category\$\{category\}`\)/);
  assert.match(filters, /ATHLETES_SPORTS/);
  assert.match(filters, /aria-expanded=\{open\}/);
  assert.match(filters, /t\("allGear"\)/);
  assert.match(english, /allGear: "All gear"/);
  assert.match(filters, /t\("allSports"\)/);
  assert.match(english, /allSports: "All sports"/);
  assert.match(filters, /t\("nearby"\)/);
  assert.match(english, /nearby: "Nearby"/);
  assert.match(page, /t\("addStoreAction"\)/);
  assert.match(english, /addStoreAction: "\+ Add store"/);
  assert.match(page, /NO_GEAR_UP_FILTERS/);
  assert.doesNotMatch(page, /source: "OWNER"|offer: "SPORTSWEAR"/);
  assert.equal(
    existsSync(
      new URL("../packages/frontend/src/gear-up/GearUpProductFilters.tsx", import.meta.url),
    ),
    false,
  );

  assert.match(card, /shop\.place\.imageUrl/);
  assert.match(card, /shop\.place\.name/);
  assert.match(card, /shop\.place\.submissionOrigin/);
  assert.match(card, /shop\.verifiedOwner/);
  assert.match(card, /shop\.sports/);
  assert.match(card, /shop\.categories/);
  assert.match(card, /shop\.offerTypes/);
  // The store card opens the shop through a stretched link on its name, not an outlined button.
  assert.doesNotMatch(card, /View Shop/);
  assert.match(card, /\/athletes\/gear-up\/shops\/\$\{shop\.place\.id\}/);
  assert.match(card, /gear-up-shop-card__title/);
  assert.match(card, /distanceLabel\(from, shop\.place\)/);
  assert.doesNotMatch(card, /km away|nearest/i);
  assert.doesNotMatch(
    card,
    /verifiedOwner\s*=\s*.*submissionOrigin|submissionOrigin\s*===.*verified/i,
  );
});

test("Gear Up discovery uses the canonical HOOMA structural tokens instead of a feature-local visual system", () => {
  const css = source("packages/frontend/src/gear-up/gear-up.css");
  const navCss = source("packages/frontend/src/watch/watch-section-actions.css");

  for (const token of [
    "--hooma-ui-bg",
    "--hooma-ui-surface",
    "--hooma-ui-surface-raised",
    "--hooma-ui-outline",
    "--hooma-ui-text",
    "--hooma-ui-text-description",
    "--hooma-ui-text-meta",
    "--hooma-ui-accent",
    "--hooma-ui-radius-card",
    "--hooma-ui-radius-control",
    "--hooma-ui-card-title",
    "--hooma-ui-body",
    "--hooma-ui-meta",
  ]) {
    assert.match(css, new RegExp(`var\\(${token}\\)`));
  }

  assert.match(css, /border:\s*1px solid var\(--hooma-ui-outline\)/);
  assert.match(navCss, /var\(--hooma-ui-outline\)/);
  assert.match(navCss, /#a9b0b4/i);
  assert.doesNotMatch(css, /border:\s*[2-9]px/);
  assert.doesNotMatch(css, /background:\s*var\(--hooma-ui-accent\)/);
});

test("Gear Up filter changes keep the previous results mounted while the next ones load", () => {
  const page = source("packages/frontend/src/gear-up/GearUpPage.tsx");
  const pane = source("packages/frontend/src/gear-up/GearUpProductsPane.tsx");
  const covers = source("packages/frontend/src/gear-up/useGearUpCoverUrls.ts");

  // Unmounting the list for a one-line status collapsed the document height, clamped the scroll
  // position and toggled the shell chrome (page flicker). Only the first load may show a status,
  // and a failed refresh keeps the previous results visible next to a Retry.
  assert.match(page, /loading && !shops\.length/);
  assert.match(page, /aria-busy=\{loading\}/);
  assert.doesNotMatch(page, /!loading && !error && shops\.length/);
  assert.doesNotMatch(page, /setShops\(\[\]\)/);
  assert.match(pane, /loading && !items\.length/);
  assert.match(pane, /aria-busy=\{loading\}/);
  assert.doesNotMatch(pane, /!loading && !error && items\.length/);
  assert.doesNotMatch(pane, /setItems\(\[\]\)/);

  // Superseded requests are aborted; hidden Stores are not refetched while Products is active;
  // a pagination cursor is only used for the query that produced it.
  assert.match(page, /AbortController/);
  assert.match(page, /mode !== "stores"\) return/);
  assert.match(pane, /page\.queryKey !== queryKey/);

  // Cover URLs are keyed by cover image identity, bounded, and refreshed on expiry or failure.
  assert.match(covers, /product\.coverImageId/);
  assert.match(covers, /expiresAt/);
  // Covers are fetched only when a tile nears the viewport and are dropped with their product.
  assert.match(covers, /retainOnly/);
  assert.match(covers, /failures/);
  assert.match(pane, /onNearViewport/);
  assert.match(pane, /covers\.retainOnly\(items\)/);
  assert.match(pane, /MAX_LISTED/);
  assert.doesNotMatch(covers, /Promise\.all/);
  // Distance-ordered pages are bound to the accepted position, not just to "has a position".
  assert.match(pane, /nearbyPositionKey\(origin\)/);
  assert.doesNotMatch(pane, /origin !== null\]/);
  assert.doesNotMatch(pane, /setImageUrls/);

  // Sport and category text on cards applies the page's own discovery filter; no second filter state.
  const card = source("packages/frontend/src/gear-up/GearUpProductPreviewCard.tsx");
  assert.match(card, /onSelectSport/);
  assert.match(pane, /filterByCategory\(current, category\)/);
  assert.match(page, /filterBySport\(current, sport\)/);
  assert.doesNotMatch(card, /useState/);

  // City/Houma choices come from the dedicated locations read, not from a result page.
  assert.match(page, /api\s*\.locationOptions/);
  assert.doesNotMatch(page, /optionSeed/);
});
