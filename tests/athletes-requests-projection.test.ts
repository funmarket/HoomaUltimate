import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

test("Athletes retires general Requests; the standalone flow and legacy API remain available", async () => {
  const [page, tabs, css, entry, router, createPage, requestRepo, taxonomyService, filters] =
    await Promise.all([
      readFile("packages/frontend/src/athletes/AthletesPages.tsx", "utf8"),
      readFile("packages/frontend/src/athletes/AthletesHubTabs.tsx", "utf8"),
      readFile("packages/frontend/src/athletes/athletes.css", "utf8"),
      readFile("packages/frontend/src/entries/athletes.ts", "utf8"),
      readFile("apps/web/src/app/router/HoomaRouter.tsx", "utf8"),
      readFile("packages/frontend/src/requests/RequestCreatePage.tsx", "utf8"),
      readFile("apps/api/src/modules/requests/infrastructure/prisma-request.repository.ts", "utf8"),
      readFile("apps/api/src/modules/help-taxonomy/application/help-taxonomy.service.ts", "utf8"),
      readFile("packages/frontend/src/requests/RequestTaxonomyFilters.tsx", "utf8"),
    ]);

  await assert.rejects(readFile("packages/frontend/src/athletes/AthletesRequestsPane.tsx"), {
    code: "ENOENT",
  });
  assert.doesNotMatch(page, /AthletesRequestsPane|tab === "requests"/);
  assert.doesNotMatch(tabs, /tab=requests|active === "requests"/);
  assert.doesNotMatch(css, /\.athletes-requests/);
  assert.doesNotMatch(entry, /requests\.css/);
  assert.match(
    router,
    /searchParams\.get\("tab"\) === "requests"\) \{\s*return <Navigate to="\/requests" replace \/>/,
  );
  assert.match(page, /t\("joinRequests"\)/);
  assert.match(page, /loadMoreRequests/);
  assert.match(createPage, /taxonomy\("REQUESTS"\)/);
  assert.match(createPage, /const createHref = "\/requests\/new"/);
  assert.match(createPage, /const returnHref = "\/requests"/);
  assert.doesNotMatch(createPage, /taxonomySurface|surface=ATHLETES|request-create-context/);
  assert.doesNotMatch(filters, /sportOnly/);
  assert.match(
    requestRepo,
    /input\.surface === "ATHLETES"[\s\S]*requestType: "SPORT"[\s\S]*NOT: \{ sport: "FOOTBALL" \}/,
  );
  assert.match(taxonomyService, /input\.surface === "ATHLETES"[\s\S]*row\.sport === "FOOTBALL"/);
});
