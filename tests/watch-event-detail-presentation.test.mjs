import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("Watch event detail is an informative card instead of form-like fact boxes", () => {
  const page = source("packages/frontend/src/events/EventDetailPage.tsx");

  assert.match(page, /className="watch-event-detail"/);
  assert.match(page, /className="watch-event-detail__venue"/);
  assert.match(page, /event\.place\.imageUrl/);
  assert.match(page, /watchAuthority/);
  assert.match(page, /event\.publisherAuthority === "VERIFIED_PLACE_OWNER"/);
  assert.match(page, /watchText\("venuePublisher"\)/);
  assert.match(page, /watchText\("communityPublisher"\)/);
  const catalog = source("packages/ui/src/i18n/catalogs/en/watch.ts");
  assert.match(catalog, /venuePublisher: "Published by venue"/);
  assert.match(catalog, /communityPublisher: "Community-published"/);
  assert.doesNotMatch(page, /Official venue|Suggested by community/);
  assert.doesNotMatch(
    page,
    /isWatch \? \([\s\S]*?<div className="play-event-card__facts">[\s\S]*?<span>Place<\/span>/,
  );
});

test("Watch event title has no decorative football icon", () => {
  const page = source("packages/frontend/src/events/EventDetailPage.tsx");
  const css = source("packages/frontend/src/events/watch-event-detail.css");

  assert.doesNotMatch(page, /className="watch-event-detail__ball"/);
  assert.doesNotMatch(css, /\.watch-event-detail__ball\s*\{/);
  assert.doesNotMatch(css, /\.watch-event-detail__title-row\s*\{[^}]*grid-template-columns/);
});

test("Watch venue photo stays fully visible and centered", () => {
  const css = source("packages/frontend/src/events/watch-event-detail.css");
  const imageRule = css.match(/\.watch-event-detail__venue-image\s*\{([^}]*)\}/)?.[1] ?? "";

  assert.match(imageRule, /object-fit:\s*contain/);
  assert.match(imageRule, /object-position:\s*center/);
  assert.doesNotMatch(imageRule, /object-fit:\s*cover/);
});

test("Creator-only Event edit authority remains capability-driven", () => {
  const page = source("packages/frontend/src/events/EventDetailPage.tsx");

  // Authority is computed server-side by the RSVP read; the page issues no separate /manage probe.
  assert.doesNotMatch(page, /eventApi\s*\.manage\(/);
  assert.match(page, /setCanManage\(result\.actions\.canManage\)/);
  // Fail closed: reset on event change and on any failed or superseded participation read.
  assert.match(page, /setCanManage\(false\);\s*setActions\(null\);\s*void reloadEvent\(\)/);
  assert.match(
    page,
    /catch \(reason\) \{\s*if \(request !== participationRequest\.current\) return;\s*\/\/[^\n]*\n\s*setCanManage\(false\)/,
  );
  assert.match(page, /\{canManage \? \(/);
  assert.match(page, /href=\{`\/events\/\$\{event\.id\}\/edit`\}/);
  assert.match(page, /\{watchText\("editEvent"\)\}/);
});

test("Watch detail remains compact and responsive on phone-width layouts", () => {
  const css = source("packages/frontend/src/events/watch-event-detail.css");
  const playCss = source("packages/frontend/src/events/play.css");

  assert.match(playCss, /^@import "\.\/watch-event-detail\.css";/);
  assert.match(css, /\.watch-event-detail__action \{[\s\S]*?min-height:\s*42px/);
  assert.doesNotMatch(css, /\.watch-event-detail__action \{[\s\S]*?width:\s*100%/);
  assert.match(css, /@media \(max-width: 520px\)/);
  assert.match(
    css,
    /@media \(max-width: 520px\)[\s\S]*?\.watch-event-detail__meta \{[\s\S]*?grid-template-columns:\s*minmax\(0, 1fr\) minmax\(0, 0\.95fr\)/,
  );
  assert.match(css, /@media \(max-width: 360px\)/);
  assert.match(
    css,
    /@media \(max-width: 360px\)[\s\S]*?\.watch-event-detail__meta \{[\s\S]*?grid-template-columns:\s*1fr/,
  );
});

test("Play event detail keeps its existing domain presentation", () => {
  const page = source("packages/frontend/src/events/PlayEventDetail.tsx");
  const facts = source("packages/frontend/src/events/PlayMatchFacts.tsx");
  const matchday = source("packages/frontend/src/events/PlayMatchdayActions.tsx");
  const lineup = source("packages/frontend/src/events/FormationBuilderPage.tsx");

  for (const fact of ["format", "pitchSurface", "level", "community"])
    assert.match(facts, new RegExp(`label=\\{t\\("${fact}"\\)\\}`));
  assert.match(facts, /play\?\.pitchSurface/);
  assert.match(page, /<PlayMatchFacts event=\{event\} \/>/);
  assert.match(page, /\/formation`\}/);
  assert.match(page, /t\("lineupAndChat"\)/);
  assert.match(lineup, /<PlayMatchChat/);
  assert.match(matchday, /t\("checkIn"\)/);
});

test("the Event venue opens on demand and never asks for GPS while routing is disabled", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const globals = new Map();
  for (const key of ["window", "document", "navigator", "HTMLElement", "Node", "React", "fetch"]) {
    globals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    if (key in dom.window && key !== "fetch")
      Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
  }
  const paths = [];
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: async (url) => {
      paths.push(String(url));
      return Response.json({
        coordinates: { latitude: 36.8, longitude: 10.18 },
        label: "Test Pitch",
        address: "Test Street",
        routingAvailable: false,
      });
    },
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: () => assert.fail("disabled directions must not request GPS") },
  });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  const { render, fireEvent, cleanup } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { EventVenueDirections } =
    await import("../packages/frontend/src/events/EventVenueDirections.tsx");
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(EventVenueDirections, { eventId: "event-1" }),
      ),
    );
    assert.deepEqual(paths, []);
    const details = view.container.querySelector("details");
    details.open = true;
    fireEvent(details, new dom.window.Event("toggle"));
    await view.findByText("Driving directions are currently unavailable.");
    assert.deepEqual(paths, ["http://localhost/api/v1/events/event-1/directions"]);
    assert.ok(view.getByRole("link", { name: "Open venue in OpenStreetMap" }));
    assert.equal(view.queryByText("Use my location for driving directions"), null);
  } finally {
    cleanup();
    for (const [key, descriptor] of globals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
