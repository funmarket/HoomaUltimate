import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("the real shared header and Telegram control return through the same router history", async () => {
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
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { BrowserRouter, useLocation, useNavigate } = await import("react-router-dom");
  const { HoomaAccountHeader } = await import("@hooma/ui/shell");
  const { showShellBack } = await import("../apps/web/src/app/shell/back-navigation.js");
  const { useTelegramBackButton } =
    await import("../apps/web/src/telegram/useTelegramBackButton.js");
  const handlers = new Set<() => void>();
  const runtime = {
    backButton: {
      show() {},
      hide() {},
      onClick: (handler: () => void) => handlers.add(handler),
      offClick: (handler: () => void) => handlers.delete(handler),
    },
  } as never;
  function Route() {
    const location = useLocation();
    const navigate = useNavigate();
    const goBack = useTelegramBackButton(runtime);
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(HoomaAccountHeader, {
        user: null,
        loading: false,
        sections: [],
        identityAction: { label: "Passport", onSelect() {} },
        onHome: () => navigate("/"),
        onGuestProfile() {},
        ...(showShellBack(location.pathname) ? { onBack: goBack } : {}),
      }),
      React.createElement(
        "button",
        { onClick: () => navigate("/events/game/formation") },
        "Open formation",
      ),
      React.createElement(
        "output",
        { "data-testid": "route" },
        location.pathname + location.search,
      ),
    );
  }
  try {
    const view = render(React.createElement(BrowserRouter, null, React.createElement(Route)));
    assert.equal(view.queryByRole("button", { name: "Go back" }), null);
    fireEvent.click(view.getByRole("button", { name: "Open formation" }));
    assert.equal(view.getByTestId("route").textContent, "/events/game/formation");
    const back = view.getByRole("button", { name: "Go back" });
    assert.equal(back.closest("header")?.getAttribute("data-page-back"), "true");
    assert.equal(view.getAllByRole("button", { name: "Go back" }).length, 1);
    fireEvent.click(back);
    await waitFor(() => assert.equal(view.getByTestId("route").textContent, "/play?tab=mine"));
    assert.equal(view.queryByRole("button", { name: "Go back" }), null);
    fireEvent.click(view.getByRole("button", { name: "Open formation" }));
    assert.equal(handlers.size, 1);
    for (const handler of handlers) handler();
    await waitFor(() => assert.equal(view.getByTestId("route").textContent, "/play?tab=mine"));
  } finally {
    cleanup();
    dom.window.close();
  }
});
