import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import "./helpers/flow-dom";

test("Arena section navigation can be deep-linked and follows browser history", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/gamers?section=challengers",
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { SportingArenaPage } = await import("../packages/frontend/src/arena/SportingArenaPage.js");
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(SportingArenaPage, {
        me: null,
        accountLoading: false,
        accountError: "",
      }),
    ),
  );

  try {
    assert.equal(
      view.getByRole("button", { name: "Challengers" }).getAttribute("aria-current"),
      "true",
    );
    fireEvent.click(view.getByRole("button", { name: "Arena" }));
    assert.equal(dom.window.location.search, "?section=arena");
    fireEvent.click(view.getByRole("button", { name: "Champions Board" }));
    assert.equal(dom.window.location.search, "?section=champions-board");

    dom.window.history.back();
    await waitFor(() => {
      assert.equal(dom.window.location.search, "?section=arena");
      assert.equal(
        view.getByRole("button", { name: "Arena" }).getAttribute("aria-current"),
        "true",
      );
    });
    dom.window.history.back();
    await waitFor(() => {
      assert.equal(dom.window.location.search, "?section=challengers");
      assert.equal(
        view.getByRole("button", { name: "Challengers" }).getAttribute("aria-current"),
        "true",
      );
    });
  } finally {
    cleanup();
    dom.window.close();
  }
});
