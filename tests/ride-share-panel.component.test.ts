import assert from "node:assert/strict";
import test from "node:test";

/**
 * The Drive home's six shortcuts. Share a Seat enters the ordinary Offer form and Request a Ride the
 * ordinary Request form, both in the page's scope; the other four carry their own shortcut.
 */
async function renderGrid(context?: "MATCHDAY" | "GENERAL") {
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true });
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { RideFeatureGrid } = await import("../packages/frontend/src/rides/RideFeatureGrid.tsx");
  const { MemoryRouter } = await import("react-router-dom");
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(RideFeatureGrid, context ? { context } : {}),
    ),
  );
}

function links(markup: string): [string, string][] {
  return [...markup.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)].map((match) => [
    match[2]!
      .replace(/<[^>]+>/g, "|")
      .split("|")
      .filter(Boolean)[0]!,
    match[1]!.replaceAll("&amp;", "&"),
  ]);
}

test("the six shortcuts enter the ordinary forms in the approved order", async () => {
  assert.deepEqual(links(await renderGrid()), [
    ["Match Day Ride", "/rides/request?context=MATCHDAY&shortcut=match-day"],
    ["Share a Seat", "/rides/offers/new"],
    ["Request a Ride", "/rides/request"],
    ["HOOMA Places", "/rides/request?context=GENERAL&shortcut=hooma-places"],
    ["Pick Me Up", "/rides/request?context=GENERAL&shortcut=pick-me-up"],
    ["On My Way", "/rides/offers/new?context=GENERAL&shortcut=on-my-way"],
  ]);
});

test("a scoped Drive page keeps its context on Share a Seat and Request a Ride", async () => {
  const hrefs = new Map(links(await renderGrid("MATCHDAY")));
  assert.equal(hrefs.get("Share a Seat"), "/rides/offers/new?context=MATCHDAY");
  assert.equal(hrefs.get("Request a Ride"), "/rides/request?context=MATCHDAY");
  assert.equal(hrefs.get("On My Way"), "/rides/offers/new?context=GENERAL&shortcut=on-my-way");
});
