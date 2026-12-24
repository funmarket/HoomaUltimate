import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import rideEnglish from "../packages/ui/src/i18n/catalogs/en/ride.ts";

const placements = [
  {
    path: "apps/web/src/home/HomePage.tsx",
    placementId: "HOME_TOP",
    forbidden: ["<HomeHero"],
  },
  {
    path: "packages/frontend/src/events/PlayPage.tsx",
    placementId: "PLAY_TOP",
    forbidden: ["<PlayHero", "play-hero-pro"],
  },
  {
    path: "packages/frontend/src/watch/WatchPage.tsx",
    placementId: "WATCH_TOP",
    forbidden: ["watch-hero"],
  },
  {
    path: "packages/frontend/src/communities/HoomaPage.tsx",
    placementId: "HOOMA_TOP",
    forbidden: ["hooma-hero panel"],
  },
  {
    path: "packages/frontend/src/teams/TeamsPage.tsx",
    placementId: "TEAMS_TOP",
    forbidden: ["<TeamsHero", "teams-hero-pro"],
  },
  {
    path: "packages/frontend/src/pitch/PitchPage.tsx",
    placementId: "PITCH_TOP",
    forbidden: ["pitch-discovery-hero"],
  },
  {
    path: "packages/frontend/src/places/PlacesPages.tsx",
    placementId: "PLACES_TOP",
    forbidden: [],
  },
  {
    path: "packages/frontend/src/requests/RequestsPage.tsx",
    placementId: "REQUESTS_TOP",
    forbidden: ["help-hero"],
  },
  {
    path: "packages/frontend/src/gear-up/GearUpPage.tsx",
    placementId: "GEAR_UP_TOP",
    forbidden: ["gear-up-hero"],
  },
  {
    path: "packages/frontend/src/rides/RideGatewayPage.tsx",
    placementId: "RIDE_TOP",
    forbidden: ["RideHero", "ride-hero"],
  },
  {
    path: "packages/frontend/src/athletes/AthletesPages.tsx",
    placementId: "ATHLETES_TOP",
    forbidden: ["athletes-hero--hub", "athletes-hero__banner"],
  },
  {
    path: "packages/frontend/src/arena/SportingArenaPage.tsx",
    placementId: "ARENA_TOP",
    forbidden: ["gamers-hero"],
  },
];

test("all canonical public roots have exactly one PageBanner page-top owner", () => {
  for (const { path, placementId, forbidden } of placements) {
    const source = readFileSync(path, "utf8");

    assert.equal(
      source.split("<PageBanner").length - 1,
      1,
      `${path} must render exactly one PageBanner`,
    );
    assert.ok(source.includes(`placementId="${placementId}"`), `${path} must own ${placementId}`);
    assert.equal(
      source.includes("/api/public/v1/banners"),
      false,
      `${path} must use the shared PageBanner API seam`,
    );

    // Suspense's own loading text is not a hero; any other fallback would be.
    const withoutSuspense = source.replaceAll("<Suspense fallback={", "<Suspense {");
    assert.equal(
      withoutSuspense.includes("fallback={"),
      false,
      `${path} must not include a legacy hero`,
    );
    for (const token of forbidden) {
      assert.equal(source.includes(token), false, `${path} must not retain ${token}`);
    }
  }
});

test("Home PageBanner route is statically imported so its first render is not gated by a lazy chunk", () => {
  const router = readFileSync("apps/web/src/app/router/HoomaRouter.tsx", "utf8");
  assert.match(router, /import \{ HomePage \} from "\.\.\/\.\.\/home\/HomePage"/);
  assert.doesNotMatch(router, /const HomePage = lazy\(/);
  assert.match(router, /<Route path="\/telegram" element=\{<HomePage \/>\} \/>/);
});

test("Ride retains its exact actions outside the optional RIDE_TOP PageBanner", () => {
  const source = readFileSync("packages/frontend/src/rides/RideGatewayPage.tsx", "utf8");
  const grid = readFileSync("packages/frontend/src/rides/RideFeatureGrid.tsx", "utf8");
  const banner = source.indexOf('placementId="RIDE_TOP"');
  const actions = source.indexOf("<RidePageBannerActions copy={copy} />");
  assert.ok(banner >= 0 && actions > banner);
  assert.match(source.slice(banner, actions), /<div className="hooma-lane--content">/);
  // Top quick actions: Browse Offers, My Rides. Request a Ride is the grid card, not a banner action.
  assert.match(source, /t\("browseOffers"\)/);
  assert.match(source, /t\("myRides"\)/);
  assert.equal(rideEnglish.browseOffers, "Browse Offers");
  assert.equal(rideEnglish.myRides, "My Rides");
  assert.ok(!source.includes("href={`/rides/request${scopedQuery}`}"));
  assert.ok(source.includes("href={`/rides/offers${scopedQuery}`}"));
  assert.ok(source.includes('href="/rides/mine"'));
  // Share a Seat and Request a Ride sit in the Share a Ride panel and keep the context-scoped links.
  assert.match(grid, /t\("shareRide"\)/);
  assert.equal(rideEnglish.shareRide, "Share a Ride");
  assert.ok(grid.includes("href={`/rides/offers/new${scopedQuery}`}"));
  assert.ok(grid.includes("href={`/rides/request${scopedQuery}`}"));
});

test("Athletes hub no longer owns a native hero or legacy delivery request", () => {
  const page = readFileSync("packages/frontend/src/athletes/AthletesPages.tsx", "utf8");
  const css = readFileSync("packages/frontend/src/athletes/athletes.css", "utf8");
  assert.ok(page.includes('placementId="ATHLETES_TOP"'));
  assert.ok(page.includes("athletes-hub-create"));
  assert.equal(page.includes("heroDelivery("), false);
  assert.equal(page.includes("page-banner__fallback"), false);
  assert.equal(css.includes("page-banner__fallback"), false);
  assert.equal(page.includes("athletes-hero--hub"), false);
});

test("superseded Home, Play and Teams hero modules and exports are removed", () => {
  const uiIndex = readFileSync("packages/ui/src/index.tsx", "utf8");

  for (const name of ["HomeHero", "PlayHero", "TeamsHero"]) {
    assert.equal(uiIndex.includes(name), false, `@hooma/ui must not export ${name}`);
  }

  assert.equal(existsSync("packages/ui/src/home/HomeHero.tsx"), false);
  assert.equal(existsSync("packages/ui/src/play/PlayHero.tsx"), false);
  assert.equal(existsSync("packages/ui/src/teams/TeamsHero.tsx"), false);
});

test("PageBanner runtime retains shared public reads without auto-rotation", () => {
  const runtime = readFileSync("packages/frontend/src/page-banner/PageBanner.tsx", "utf8");

  assert.ok(runtime.includes("publicRead(placementId)"));
  assert.equal(runtime.includes("setInterval"), false);
  assert.equal(runtime.includes("setTimeout"), false);
});

test("Watch uses its canonical managed placement without retired hero presentation", () => {
  const page = readFileSync("packages/frontend/src/watch/WatchPage.tsx", "utf8");
  const css = readFileSync("packages/frontend/src/watch/watch.css", "utf8");
  assert.equal(page.split("<PageBanner").length - 1, 1);
  assert.ok(page.includes('placementId="WATCH_TOP"'));
  assert.equal(page.includes("page-banner__body--watch"), false);
  assert.equal(css.includes("page-banner__body--watch"), false);
  assert.ok(page.includes("<WatchSectionNavigation"));
});

test("desktop banner controls retain original 48rem spacing", () => {
  const css = readFileSync("packages/frontend/src/page-banner/page-banner.css", "utf8");
  assert.match(
    css,
    /@media \(min-width: 48rem\) \{\s*\.page-banner__controls \{\s*right: 1rem;\s*bottom: 1rem;\s*\}\s*\}/,
  );
});

test("PageBanner frame follows decoded image geometry without a fixed 18:13 placeholder", () => {
  const css = readFileSync("packages/frontend/src/page-banner/page-banner.css", "utf8");
  assert.doesNotMatch(css, /aspect-ratio:\s*18\s*\/\s*13/);
  assert.match(css, /\.page-banner__image\s*\{[^}]*height:\s*auto/);
  assert.doesNotMatch(css, /\.page-banner--home\s*\{/);
});
