import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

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

test("a failed first field read shows the error, not an endless spinner or a false empty list", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1&section=fields",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/pitch/place-1/manage"))
      return json({
        place,
        verifiedOwnership: true,
        pendingApplication: null,
        latestRejectedApplication: null,
        approvedPitch: {
          id: "cap",
          summary: "d",
          hourlyRateMinor: 1,
          currency: "TND",
          approvedAt: null,
        },
      });
    if (path.endsWith("/pitch/place-1/resources"))
      return json({ error: { code: "SERVER_ERROR", message: "Fields are down" } }, 500);
    if (path.endsWith("/bookings")) return json({ items: [], nextCursor: null });
    return json([]);
  }) as typeof fetch;
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchManagePage } = await import("../packages/frontend/src/pitch/PitchManagePage.tsx");
  const { BrowserRouter } = await import("react-router-dom");
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(BrowserRouter, null, React.createElement(PitchManagePage)),
      ),
    );
    await waitFor(() => assert.ok(view.getAllByRole("alert").length >= 1));
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(view.queryByText("No rentable fields have been added to this Pitch."), null);
    assert.equal(view.queryAllByText("Loading fields…").length, 0);
  } finally {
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
});
