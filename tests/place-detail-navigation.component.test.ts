import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

async function renderPlace(search: string, hasApprovedPitch: boolean) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/places/place-1" + search,
  });
  const globals = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "FormData",
  ];
  const previous = new Map(
    globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of globals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const requests: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(url.pathname);
    if (url.pathname === "/api/public/v1/places/place-1")
      return Response.json({
        id: "place-1",
        slug: "place-1",
        name: "Test Place",
        address: "1 Field Road",
        city: null,
        houma: null,
        countryCode: null,
        timezone: null,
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
        submissionOrigin: "FANHUB",
        hasApprovedPitch,
      });
    if (url.pathname === "/api/public/v1/events")
      return Response.json({ items: [], nextCursor: null });
    if (url.pathname === "/api/public/v1/auth/session") return Response.json(null);
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  }) as typeof fetch;
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter, Routes, Route, useLocation } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PlaceDetailPage } = await import("../packages/frontend/src/places/PlaceDetailPage.tsx");
  function Destination() {
    const location = useLocation();
    return React.createElement("output", null, location.pathname + location.search);
  }
  const view = render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/places/place-1" + search] },
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: "/places/:placeId",
            element: React.createElement(PlaceDetailPage, { placeId: "place-1" }),
          }),
          React.createElement(Route, {
            path: "/pitch/:placeId",
            element: React.createElement(Destination),
          }),
        ),
      ),
    ),
  );
  return {
    view,
    requests,
    waitFor,
    close() {
      cleanup();
      globalThis.fetch = originalFetch;
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
      else Reflect.deleteProperty(globalThis, "React");
      dom.window.close();
    },
  };
}

test("legacy Pitch link reaches the Pitch route with claim context and no Watch feed", async () => {
  const page = await renderPlace("?claim=1", true);
  try {
    await page.view.findByText("/pitch/place-1?claim=1");
    assert.equal(page.requests.includes("/api/public/v1/events"), false);
    assert.equal(page.view.queryByRole("link", { name: "Back to Watch" }), null);
  } finally {
    page.close();
  }
});

for (const [title, search, hasApprovedPitch] of [
  ["explicit Watch directory entry", "?surface=watch", true],
  ["ordinary Place", "", false],
] as const) {
  test(title + " retains Watch navigation and feed", async () => {
    const page = await renderPlace(search, hasApprovedPitch);
    try {
      const back = await page.view.findByRole("link", { name: "Back to Watch" });
      assert.equal(back.getAttribute("href"), "/watch");
      await page.waitFor(() => assert.ok(page.requests.includes("/api/public/v1/events")));
    } finally {
      page.close();
    }
  });
}
