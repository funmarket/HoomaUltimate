import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css"))
      return { format: "module", source: "export default {};", shortCircuit: true };
    return nextLoad(url, context);
  },
});

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });

test("Discover keeps search visible and preserves secondary filters until cleared", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const rtl = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { TeamsPage } = await import("../packages/frontend/src/teams/TeamsPage.js");

  const searches: URLSearchParams[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/teams")) {
      searches.push(url.searchParams);
      return json({ items: [], nextCursor: null });
    }
    return json({ error: { message: "unauthenticated" } }, 401);
  }) as typeof fetch;

  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/teams"] },
        React.createElement(TeamsPage),
      ),
    ),
  );
  const search = view.getByRole("searchbox", { name: "Search teams" }) as HTMLInputElement;
  assert.equal(search.placeholder, "Find your next team...");
  const toggle = view.getByRole("button", { name: "Team filters" });
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(view.queryByRole("textbox", { name: "City" }), null);
  rtl.fireEvent.change(search, { target: { value: "raiders" } });
  assert.equal(toggle.hasAttribute("data-active"), false);
  rtl.fireEvent.click(toggle);
  const city = view.getByRole("textbox", { name: "City" }) as HTMLInputElement;
  const houma = view.getByRole("textbox", { name: "Houma" }) as HTMLInputElement;
  rtl.fireEvent.change(city, { target: { value: "Tunis" } });
  rtl.fireEvent.change(houma, { target: { value: "La Marsa" } });
  await rtl.waitFor(() =>
    assert.equal(searches.at(-1)?.toString(), "search=raiders&city=Tunis&houma=La+Marsa&limit=30"),
  );
  rtl.fireEvent.click(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal(toggle.getAttribute("aria-label"), "Team filters, 2 active");
  rtl.fireEvent.click(toggle);
  assert.equal(city.value, "Tunis");
  assert.equal(houma.value, "La Marsa");
  rtl.fireEvent.click(view.getByRole("button", { name: "Clear filters" }));
  assert.equal(search.value, "raiders");
  assert.equal(toggle.hasAttribute("data-active"), false);
  await rtl.waitFor(() => assert.equal(searches.at(-1)?.toString(), "search=raiders&limit=30"));
  rtl.fireEvent.change(search, { target: { value: "" } });
  await rtl.waitFor(() => assert.equal(searches.at(-1)?.toString(), "limit=30"));
  assert.equal(view.getByRole("link", { name: "Create team" }).getAttribute("href"), "/teams/new");
  rtl.cleanup();
});
