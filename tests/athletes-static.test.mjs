import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import communityEnglish from "../packages/ui/src/i18n/catalogs/en/community.ts";

const router = readFileSync("apps/web/src/app/router/HoomaRouter.tsx", "utf8");
const hoomaPage = readFileSync("packages/frontend/src/communities/HoomaPage.tsx", "utf8");
const athletesPage = readFileSync("packages/frontend/src/athletes/AthletesPages.tsx", "utf8");
const api = readFileSync("packages/frontend/src/athletes/api.ts", "utf8");

test("Athletes routes are registered without changing Home or bottom navigation", () => {
  assert.match(router, /path="\/athletes"/);
  assert.match(router, /path="\/athletes\/new"/);
  assert.match(router, /path="\/athletes\/venues" element=\{<AthletesHubRoute showVenues \/>\}/);
  assert.match(router, /path="\/athletes\/gear-up"/);
  assert.match(router, /path="\/athletes\/gear-up\/shops\/:placeId"/);
  assert.match(router, /path="\/athletes\/gear-up\/products\/:productId"/);
  assert.match(router, /path="\/athletes\/:athletesCommunityId"/);
  assert.doesNotMatch(router, /bottom.*Athletes|Athletes.*bottom/i);
});

test("Athletes create entry delegates authentication to app account state", () => {
  assert.match(athletesPage, /export function AthletesPage\(\{[\s\S]*onCreateCommunity/);
  assert.match(athletesPage, /onClick=\{onCreateCommunity\}/);
  assert.doesNotMatch(athletesPage, /Sign in to create/);
  const athletesHub = athletesPage.slice(
    athletesPage.indexOf("export function AthletesPage"),
    athletesPage.indexOf("export function CreateAthletesPage"),
  );
  assert.doesNotMatch(athletesHub, /authenticationHref/);

  const hubRoute = router.slice(
    router.indexOf("function AthletesHubRoute("),
    router.indexOf("function AthletesDetailRoute()"),
  );
  assert.match(hubRoute, /useAccount\(\)/);
  assert.match(hubRoute, /if \(loading\) return;/);
  assert.match(hubRoute, /if \(me\)[\s\S]*navigate\("\/athletes\/new"\)/);
  assert.match(hubRoute, /if \(error\) return;/);
  assert.ok(
    hubRoute.indexOf("if (me)") < hubRoute.indexOf("if (error)"),
    "signed-in account must take precedence over auxiliary account authority errors",
  );
  assert.match(hubRoute, /createCommunityDisabled=\{loading \|\| Boolean\(error && !me\)\}/);
  assert.match(hubRoute, /authenticationHref\("\/athletes\/new"\)/);

  assert.match(router, /path="\/athletes" element=\{<AthletesHubRoute \/>\}/);
});

test("create forms that need an account ask for it before the visitor types", () => {
  const gated =
    router.match(/<Route element=\{<RequireAccount \/>\}>([\s\S]*?)<\/Route>/)?.[1] ?? "";
  for (const path of [
    "/athletes/new",
    "/hooma/new",
    "/pitch/new",
    "/places/new",
    "/rides/offers/new",
    "/rides/request",
  ])
    assert.ok(gated.includes(`<Route path="${path}" element=`), path);
});

test("HOOMA page links Athletes separately from HOOMA Community creation", () => {
  assert.match(hoomaPage, /t\("moreHoomaUpper"\)/);
  assert.equal(communityEnglish.moreHoomaUpper, "MORE IN HOOMA");
  assert.match(hoomaPage, /navigate\("\/athletes"\)/);
  const createSection = hoomaPage.slice(
    hoomaPage.indexOf("hooma-create-section"),
    hoomaPage.indexOf("hooma-memberships"),
  );
  assert.doesNotMatch(createSection, /Athletes|TEAM|ULTRAS|What are you starting\?/);
});

test("frontend Athletes API does not use Communities create or a generic creator", () => {
  assert.match(api, /export function createAthletesApi/);
  assert.match(api, /\/api\/v1\/athletes/);
  assert.doesNotMatch(api, /createEntity|CreateAnything|api\.communities\.create\(.*athletes/is);
});

test("frontend Athletes API exposes existing archive and member-role operations", () => {
  const athletesApi = api;

  assert.match(
    athletesApi,
    /archive: \(id: string\) =>[\s\S]*?`\/api\/v1\/athletes\/\$\{encodeURIComponent\(id\)\}`[\s\S]*?method: "DELETE"/,
  );
  assert.match(
    athletesApi,
    /setMemberRole: \(id: string, userId: string, role: "MODERATOR" \| "MEMBER"\) =>[\s\S]*?`\/api\/v1\/athletes\/\$\{encodeURIComponent\(id\)\}\/members\/\$\{encodeURIComponent\(userId\)\}\/role`[\s\S]*?method: "PATCH"[\s\S]*?JSON\.stringify\(\{ role \}\)/,
  );
});
