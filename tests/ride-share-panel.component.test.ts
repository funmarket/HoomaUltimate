import assert from "node:assert/strict";
import test from "node:test";

/**
 * The Drive grid's Share a Ride panel: Share a Seat enters the ordinary Offer form and Request a
 * Ride the ordinary Request form, both in the page's scope. On My Way stays its own shortcut.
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

function links(markup: string): Map<string, string> {
  const found = new Map<string, string>();
  for (const match of markup.matchAll(/<a [^>]*href="([^"]+)"[^>]*>(.*?)<\/a>/gs)) {
    const text = match[2]!.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
    found.set(text.split("|").filter(Boolean)[0]!, match[1]!.replaceAll("&amp;", "&"));
  }
  return found;
}

test("the Share a Ride panel offers Share a Seat and Request a Ride through the ordinary forms", async () => {
  const markup = await renderGrid();
  const hrefs = links(markup);
  assert.match(markup, /<h2[^>]*>Share a Ride<\/h2>/);
  assert.match(markup, /Travel together\. Share the journey\./);
  assert.equal(hrefs.get("Share a Seat"), "/rides/offers/new");
  assert.equal(hrefs.get("Request a Ride"), "/rides/request");
  assert.equal(markup.includes("Offer Seats"), false);
});

test("a scoped Drive page keeps its context on both panel links", async () => {
  const hrefs = links(await renderGrid("MATCHDAY"));
  assert.equal(hrefs.get("Share a Seat"), "/rides/offers/new?context=MATCHDAY");
  assert.equal(hrefs.get("Request a Ride"), "/rides/request?context=MATCHDAY");
});

test("On My Way stays a distinct GENERAL shortcut below the panel", async () => {
  const markup = await renderGrid("MATCHDAY");
  assert.equal(
    links(markup).get("On My Way"),
    "/rides/offers/new?context=GENERAL&shortcut=on-my-way",
  );
  assert.ok(markup.indexOf("Share a Ride") < markup.indexOf("On My Way"));
});
