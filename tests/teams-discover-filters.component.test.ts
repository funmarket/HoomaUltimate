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

async function renderDiscover(list: (params: URLSearchParams) => Response | Promise<Response>) {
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

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/teams")) {
      return list(url.searchParams);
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
  return { rtl, view };
}

test("Discover keeps search visible and preserves secondary filters until cleared", async () => {
  const searches: URLSearchParams[] = [];
  const { rtl, view } = await renderDiscover((params) => {
    searches.push(params);
    return json({ items: [], nextCursor: null });
  });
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

function team(id: string) {
  return { id, name: id, _count: { players: 5 }, memberPreview: [] };
}

function deferredPage() {
  let resolve!: (response: Response) => void;
  const promise = new Promise<Response>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("an old page cannot append Teams or replace the new search cursor", async (t) => {
  const stale = deferredPage();
  const { rtl, view } = await renderDiscover((params) => {
    if (params.get("cursor") === "old") return stale.promise;
    if (params.get("cursor") === "fresh")
      return json({ items: [team("Next team")], nextCursor: null });
    const filtered = params.has("search");
    return json({
      items: [team(filtered ? "Current team" : "Original team")],
      nextCursor: filtered ? "fresh" : "old",
    });
  });
  t.after(rtl.cleanup);
  rtl.fireEvent.click(await view.findByRole("button", { name: "Load more Teams" }));
  rtl.fireEvent.change(view.getByRole("searchbox"), { target: { value: "Current" } });
  await view.findByText("Current team");
  await rtl.act(async () => {
    stale.resolve(json({ items: [team("Stale team")], nextCursor: null }));
  });
  assert.ok(!view.queryByText("Stale team"));
  rtl.fireEvent.click(view.getByRole("button", { name: "Load more Teams" }));
  await view.findByText("Next team");
  assert.ok(view.getByText("Current team"));
  assert.equal(view.queryByRole("button", { name: "Load more Teams" }), null);
});

test("a late pagination failure cannot interrupt a pending City query or leak its cursor", async (t) => {
  const stale = deferredPage();
  const current = deferredPage();
  const { rtl, view } = await renderDiscover((params) => {
    if (params.has("cursor")) return stale.promise;
    if (params.has("city")) return current.promise;
    return json({ items: [team("Original team")], nextCursor: "old" });
  });
  t.after(rtl.cleanup);
  rtl.fireEvent.click(await view.findByRole("button", { name: "Load more Teams" }));
  rtl.fireEvent.click(view.getByRole("button", { name: "Team filters" }));
  rtl.fireEvent.change(view.getByLabelText("City"), { target: { value: "Tunis" } });
  await rtl.act(async () => {
    stale.resolve(json({ error: { message: "Old page failed" } }, 500));
  });
  assert.ok(!view.container.querySelector(".error-box"));
  assert.equal(view.queryByRole("button", { name: "Load more Teams" }), null);
  await rtl.act(async () => {
    current.resolve(json({ error: { message: "Current query failed" } }, 500));
  });
  assert.ok(view.container.querySelector(".error-box"));
  assert.equal(view.queryByRole("button", { name: "Load more Teams" }), null);
});
