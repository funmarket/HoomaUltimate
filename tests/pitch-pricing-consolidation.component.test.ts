import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type * as ReactNs from "react";
import type * as TestingLibrary from "@testing-library/react";
import type { HoomaFrontendProvider } from "../packages/frontend/src/context.tsx";

const LEGACY_RATE_MINOR = 50_000;

const place = {
  id: "place-1",
  slug: "p",
  name: "Demo Pitch",
  address: "1 Rue",
  city: "Tunis",
  houma: null,
  countryCode: "TN",
  timezone: "Africa/Tunis",
  latitude: null,
  longitude: null,
  phone: null,
  websiteUrl: null,
  imageUrl: null,
  images: [],
  description: null,
  category: null,
  email: null,
  menuItems: [],
  submissionOrigin: null,
  moderationStatus: "APPROVED",
  archivedAt: null,
  mediaImageLimit: 3,
};

const field = {
  id: "field-1",
  placeId: "place-1",
  name: "North field",
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  baseRateMinor: 40_000,
  currency: "TND",
  archivedAt: null,
};

type Rates = Array<{ resourceId: string; name: string; amountMinor: number; currency: string }>;

function publicPitch(resourcePricing: {
  activeResourceCount: number;
  rates: Rates;
  startingRate: { amountMinor: number; currency: string } | null;
}) {
  return {
    id: "cap",
    directorySource: "FANHUB",
    hasActiveVerifiedOwnership: false,
    summary: null,
    hourlyRateMinor: LEGACY_RATE_MINOR,
    currency: "TND",
    resourcePricing,
    place,
  };
}

async function withDom<T>(
  route: (path: string, method: string) => unknown,
  run: (ctx: {
    React: typeof ReactNs;
    testing: typeof TestingLibrary;
    Provider: typeof HoomaFrontendProvider;
    calls: string[];
  }) => Promise<T>,
): Promise<T> {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1&section=pricing",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const calls: string[] = [];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? "GET";
    calls.push(`${method} ${path}`);
    const body = route(path, method);
    return body === undefined
      ? new Response(JSON.stringify({ error: { code: "NOT_MOCKED", message: "mock" } }), {
          status: 404,
          headers: { "content-type": "application/json" },
        })
      : new Response(JSON.stringify(body), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
  }) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const testing = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    return await run({ React, testing, Provider: HoomaFrontendProvider, calls });
  } finally {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
}

const manageRoute = (path: string) => {
  if (path.endsWith("/auth/session") || path.endsWith("/api/v1/me")) return undefined;
  if (path.endsWith("/pitch/place-1/manage"))
    return {
      place,
      verifiedOwnership: true,
      pendingApplication: null,
      latestRejectedApplication: null,
      approvedPitch: {
        id: "cap",
        summary: "Public description.",
        hourlyRateMinor: LEGACY_RATE_MINOR,
        currency: "TND",
        approvedAt: null,
      },
    };
  if (path.endsWith("/pitch/place-1/resources")) return [field];
  if (path.endsWith("/schedule")) return [];
  if (path.endsWith("/rates"))
    return { resourceId: "field-1", baseRateMinor: 40_000, currency: "TND", rules: [] };
  if (path.endsWith("/bookings")) return { items: [], nextCursor: null };
  if (path.includes("/calendar/day"))
    return {
      resourceId: "field-1",
      resourceName: "North field",
      date: "2026-12-07",
      timeZone: "Africa/Tunis",
      bookable: true,
      unavailableReason: null,
      setupMissing: [],
      slots: [],
    };
  if (path.includes("/calendar"))
    return {
      resourceId: "field-1",
      resourceName: "North field",
      month: "2026-12",
      timeZone: "Africa/Tunis",
      bookable: true,
      unavailableReason: null,
      setupMissing: [],
      days: [],
    };
  return undefined;
};

test("Manage Pitch has no venue-wide hourly rate editor; per-field pricing is the only price editor", async () => {
  await withDom(manageRoute, async ({ React, testing, Provider, calls }) => {
    const { PitchManagePage } = await import("../packages/frontend/src/pitch/PitchManagePage.tsx");
    const { BrowserRouter } = await import("react-router-dom");
    const view = testing.render(
      React.createElement(
        Provider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(BrowserRouter, null, React.createElement(PitchManagePage)),
      ),
    );
    await testing.waitFor(() => assert.ok(view.getByRole("heading", { name: "Pricing" })));

    assert.equal(view.queryByLabelText("Hourly rental price"), null);
    assert.equal(view.queryByText("Manage rental offer"), null);
    assert.equal(view.queryByRole("button", { name: "Save changes" }), null);
    // The approved venue-wide rate is no longer presented as the current public price.
    assert.equal(view.queryByText(/50\.?0*0? TND \/ hour/), null);
    assert.equal(view.queryByRole("button", { name: "Manage hours" }), null);
    // Choosing the field in the Pricing section is the pricing entry point.
    await testing.waitFor(() => assert.ok(view.getByRole("button", { name: "Save rates" })));
    assert.ok(view.getByLabelText("Field name"));
    assert.ok(!calls.some((call) => call.startsWith("PATCH ")));
  });
});

test("public Pitch price is derived from field pricing, never the legacy venue-wide rate", async () => {
  await withDom(
    () => undefined,
    async ({ React, testing, Provider }) => {
      Object.defineProperty(globalThis, "ResizeObserver", {
        configurable: true,
        writable: true,
        value: class {
          observe() {}
          disconnect() {}
          unobserve() {}
        },
      });
      const { PitchTicket } = await import("../packages/frontend/src/pitch/PitchTicket.tsx");
      const show = (item: ReturnType<typeof publicPitch>) =>
        testing.render(
          React.createElement(
            Provider,
            { transport: { baseUrl: "http://localhost" } },
            React.createElement(PitchTicket, { item: item as never }),
          ),
        );

      const noFields = show(publicPitch({ activeResourceCount: 0, rates: [], startingRate: null }));
      assert.ok(noFields.getByText("Rates being set"));
      assert.equal(noFields.container.textContent?.includes("500"), false);
      noFields.unmount();

      const priced = show(
        publicPitch({
          activeResourceCount: 2,
          rates: [
            { resourceId: "a", name: "A", amountMinor: 40_000, currency: "TND" },
            { resourceId: "b", name: "B", amountMinor: 30_000, currency: "TND" },
          ],
          startingRate: { amountMinor: 30_000, currency: "TND" },
        }),
      );
      assert.ok(priced.getByText("FROM RATE"));
      assert.equal(priced.container.textContent?.includes("500"), false);
      assert.ok(priced.container.querySelector(".pitch-ticket__rate-value strong"));
      assert.match(priced.container.textContent ?? "", /30/);
      priced.unmount();

      const mixed = show(
        publicPitch({
          activeResourceCount: 2,
          rates: [
            { resourceId: "a", name: "A", amountMinor: 40_000, currency: "TND" },
            { resourceId: "b", name: "B", amountMinor: 30_000, currency: "EUR" },
          ],
          startingRate: null,
        }),
      );
      assert.ok(mixed.getByText("Field-specific rates"));
    },
  );
});
