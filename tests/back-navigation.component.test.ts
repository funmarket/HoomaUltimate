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

test("the real shell adds no automatic Back while native Telegram Back preserves router history", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/play?tab=mine",
    pretendToBeVisual: true,
  });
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
  dom.window.scrollTo = () => {};
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { BrowserRouter, useLocation, useNavigate } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AccountProvider } = await import("../apps/web/src/account/AccountProvider");
  const { HoomaShell } = await import("../apps/web/src/app/shell/HoomaShell");
  const handlers = new Set<() => void>();
  const runtime = {
    initData: "",
    colorScheme: null,
    connect: () => () => {},
    backButton: {
      show() {},
      hide() {},
      onClick: (handler: () => void) => handlers.add(handler),
      offClick: (handler: () => void) => handlers.delete(handler),
    },
  } as never;
  const destinations = [
    "/pitch",
    "/places",
    "/rides",
    "/teams",
    "/gamers",
    "/events/game/formation",
  ];
  function Route() {
    const location = useLocation();
    const navigate = useNavigate();
    return React.createElement(
      React.Fragment,
      null,
      ...destinations.map((path) =>
        React.createElement("button", { key: path, onClick: () => navigate(path) }, path),
      ),
      React.createElement("a", { className: "hooma-back-link", href: "/play" }, "Page return"),
      React.createElement(
        "output",
        { "data-testid": "route" },
        location.pathname + location.search,
      ),
    );
  }
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ error: { message: "not signed in" } }), {
      status: 401,
      headers: { "content-type": "application/json" },
    });
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(
          BrowserRouter,
          null,
          React.createElement(
            AccountProvider,
            null,
            React.createElement(HoomaShell, { runtime }, React.createElement(Route)),
          ),
        ),
      ),
    );
    for (const path of destinations) {
      fireEvent.click(view.getByRole("button", { name: path }));
      assert.equal(view.getByTestId("route").textContent, path);
      assert.ok(
        !view.container.querySelector(".hooma-shell-back, .hooma-shell-back--banner"),
        `Unexpected automatic Back on ${path}`,
      );
      assert.equal(view.getByRole("link", { name: "Page return" }).getAttribute("href"), "/play");
      assert.equal(handlers.size, 1);
      for (const handler of handlers) handler();
      await waitFor(() => assert.equal(view.getByTestId("route").textContent, "/play?tab=mine"));
    }
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
