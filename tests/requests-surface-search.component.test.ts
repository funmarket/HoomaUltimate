import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";
import { requestsTaxonomy } from "./fixtures/requests-taxonomy.js";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

function installDom(url: string) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    FormData: dom.window.FormData,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  return dom;
}

function json(body: unknown) {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
}

test("Standalone search retains all roots until the user selects a Request type", async () => {
  const dom = installDom("http://localhost/requests");
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    calls.push(`${init?.method ?? "GET"} ${url.pathname}${url.search}`);
    if (url.pathname === "/api/public/v1/auth/session") return json(null);
    if (url.pathname === "/api/public/v1/help/taxonomy") {
      return json({
        ...requestsTaxonomy,
        sports: [
          ...requestsTaxonomy.sports,
          { ...requestsTaxonomy.sports[0], sport: "FOOTBALL", label: "Football" },
        ],
      });
    }
    if (url.pathname === "/api/public/v1/requests") {
      return json({ items: [], nextCursor: null });
    }
    return json({ error: { code: "NOT_FOUND", message: `Unexpected ${url.pathname}` } });
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, writable: true, configurable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { RequestsPage } = await import("../packages/frontend/src/requests/RequestsPage.js");
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(RequestsPage),
    ),
  );

  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: "All Requests" })));
    await waitFor(() => assert.ok(view.getByText("No Requests are listed yet.")));
    calls.length = 0;
    fireEvent.change(view.getByLabelText("Search Requests"), {
      target: { value: "racket partner" },
    });
    await waitFor(
      () => {
        assert.deepEqual(
          calls.filter((call) => call.includes("/requests")),
          ["GET /api/public/v1/requests?q=racket+partner"],
        );
      },
      { timeout: 1000 },
    );
    fireEvent.click(view.getByRole("button", { name: "Community" }));
    await waitFor(() => {
      const query = new URL(
        calls
          .filter((call) => call.includes("/requests"))
          .at(-1)!
          .slice(4),
        "http://api.test",
      ).searchParams;
      assert.equal(query.get("requestType"), "COMMUNITY");
      assert.equal(query.get("q"), "racket partner");
      assert.equal(query.has("surface"), false);
    });
    fireEvent.click(view.getByRole("button", { name: "Sport" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Football" })));
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});
