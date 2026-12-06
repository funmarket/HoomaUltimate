import assert from "node:assert/strict";
import test from "node:test";

/**
 * Behavioural coverage for the Offer create page's shortcut presentation. The real page renders
 * in jsdom against a stubbed transport, so the assertions read what the user is shown.
 */

import type * as RtlTypes from "@testing-library/react";

type Rtl = typeof RtlTypes;
let rtl: Rtl;

function transportRoutes() {
  return async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return Response.json(null);
    return Response.json({ items: [], nextCursor: null });
  };
}

async function withOfferCreatePage(
  search: string,
  run: (view: ReturnType<Rtl["render"]>) => Promise<void>,
) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: `http://localhost/rides/offers/new${search}`,
  });
  const domGlobals = ["window", "document", "HTMLElement", "Element", "Node", "Event", "FormData"];
  const keys = [...domGlobals, "navigator", "fetch", "React"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of domGlobals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: { userAgent: "ride-offer-shortcut-test" },
  });
  globalThis.fetch = transportRoutes() as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    rtl = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { RideOfferCreatePage } =
      await import("../packages/frontend/src/rides/RideOfferCreatePage.tsx");
    const rendered = rtl.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(RideOfferCreatePage, {}),
      ),
    );
    try {
      await run(rendered);
    } finally {
      rtl.cleanup();
    }
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as unknown as Record<string, unknown>)[key];
    }
  }
}

test("an On My Way offer asks no ride-type question and shows its guidance", async () => {
  await withOfferCreatePage("?context=GENERAL&shortcut=on-my-way", async (view) => {
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.ok(view.getByText(/You are already planning a journey/));
    assert.equal(view.queryByText(/visible on the public map/) !== null, true);
  });
});

test("a plain Offer entry is an ordinary GENERAL offer with no Matchday/Anywhere choice", async () => {
  await withOfferCreatePage("", async (view) => {
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.equal(view.queryByText("TRIP"), null, "the ordinary offer has no generic TRIP heading");
    assert.ok(view.getByLabelText("Where are you leaving from?"));
  });
});

test("On My Way and Ride Services drop the generic TRIP heading and name their own origin and destination", async () => {
  await withOfferCreatePage("?context=GENERAL&shortcut=on-my-way", async (view) => {
    assert.equal(view.queryByText("TRIP"), null, "On My Way has no generic TRIP heading");
    const origin = view.getByLabelText("Where are you leaving from?");
    const destination = view.getByLabelText("Where are you going?");
    assert.ok(origin.compareDocumentPosition(destination) & 4, "origin precedes destination");
  });
  await withOfferCreatePage("?context=GENERAL&shortcut=ride-services", async (view) => {
    assert.equal(view.queryByText("TRIP"), null, "Ride Services has no generic TRIP heading");
    assert.ok(view.getByText("Offer transportation to people who need a ride."));
    view.getByLabelText("Where are you leaving from?");
  });
});
