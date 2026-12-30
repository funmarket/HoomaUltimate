import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import athletesEnglish from "../packages/ui/src/i18n/catalogs/en/athletes.ts";

test("Athletes exposes canonical non-football Requests without owning Request persistence", async () => {
  const [page, tabs, pane, createPage, requestRepo, taxonomyService, filters] = await Promise.all([
    readFile("packages/frontend/src/athletes/AthletesPages.tsx", "utf8"),
    readFile("packages/frontend/src/athletes/AthletesHubTabs.tsx", "utf8"),
    readFile("packages/frontend/src/athletes/AthletesRequestsPane.tsx", "utf8"),
    readFile("packages/frontend/src/requests/RequestCreatePage.tsx", "utf8"),
    readFile("apps/api/src/modules/requests/infrastructure/prisma-request.repository.ts", "utf8"),
    readFile("apps/api/src/modules/help-taxonomy/application/help-taxonomy.service.ts", "utf8"),
    readFile("packages/frontend/src/requests/RequestTaxonomyFilters.tsx", "utf8"),
  ]);

  assert.match(page, /tab === "communities" \|\| tab === "requests"/);
  assert.match(tabs, /\{t\("communities"\)\}/);
  assert.equal(athletesEnglish.communities, "Communities");
  assert.match(tabs, />\s*Gear Up\s*</);
  assert.doesNotMatch(tabs, /\/arena/, "Arena is reached from the bottom bar");
  assert.match(tabs, />\s*Requests\s*</);
  assert.match(tabs, /to="\/athletes\?tab=requests"/);
  assert.match(page, /<AthletesRequestsPane \/>/);
  assert.match(pane, /surface: "ATHLETES"/);
  assert.match(pane, /requestType: "SPORT"/);
  assert.match(pane, /sportOnly/);
  assert.match(pane, /taxonomy\("ATHLETES"\)/);
  assert.match(pane, /createRequestsApi/);
  assert.match(pane, /RequestFeed/);
  assert.match(pane, /RequestTaxonomyFilters/);
  assert.match(pane, /href="\/requests\/new\?surface=ATHLETES"/);
  assert.doesNotMatch(pane, /(?:interface|type|class)\s+AthleteRequest\b|createAthletesRequestApi/);
  assert.match(createPage, /return surface === "ATHLETES" \? "ATHLETES" : "REQUESTS";/);
  assert.match(createPage, /taxonomySurface === "ATHLETES"[\s\S]*\? "\/athletes\?tab=requests"/);
  assert.match(createPage, /taxonomySurface === "REQUESTS" \? "" : "SPORT"/);
  assert.match(createPage, /Athletes Sport Request/);
  assert.match(
    createPage,
    /\{requestType === "SPORT" \? \(\s*<div className="request-field">\s*<label[^>]*htmlFor="request-create-sport"/,
  );
  assert.match(createPage, /taxonomy\.sports\.map/);
  assert.match(filters, /readonly sportOnly\?: boolean/);
  assert.match(
    requestRepo,
    /input\.surface === "ATHLETES"[\s\S]*requestType: "SPORT"[\s\S]*NOT: \{ sport: "FOOTBALL" \}/,
  );
  assert.match(taxonomyService, /input\.surface === "ATHLETES"[\s\S]*row\.sport === "FOOTBALL"/);
});
