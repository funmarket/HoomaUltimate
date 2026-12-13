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

test("Discover filters collapse into one compact toggle that keeps the Search, City and Houma state", async () => {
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

  const searches: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/teams")) {
      searches.push(url.searchParams.get("search") ?? "");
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
  const toggle = await view.findByRole("button", { name: /Search & filters/ });
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  rtl.fireEvent.click(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  rtl.fireEvent.change(view.getByLabelText("Search"), { target: { value: "raiders" } });
  rtl.fireEvent.change(view.getByLabelText("City"), { target: { value: "Ulaanbaatar" } });
  assert.ok(view.getByLabelText("2 active"));
  await rtl.waitFor(() => {
    if (!searches.includes("raiders")) throw new Error("search not applied");
  });
  // Collapsing keeps the entered values and the filtered result.
  rtl.fireEvent.click(toggle);
  assert.equal(toggle.getAttribute("aria-expanded"), "false");
  assert.equal((view.getByLabelText("Search") as HTMLInputElement).value, "raiders");
  assert.ok(view.getByLabelText("Houma"));
  rtl.cleanup();
});
