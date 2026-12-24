import assert from "node:assert/strict";
import { test } from "node:test";
import React from "react";
import { JSDOM } from "jsdom";
import { changeInterfaceLanguage, setInterfaceProduct } from "@hooma/ui/i18n";
import { HoomaFrontendProvider } from "../packages/frontend/src/context.js";
import { PlayOrganizerStrip } from "../packages/frontend/src/events/PlayOrganizerStrip.js";

const creator = {
  username: "keeper",
  displayName: "Sample Keeper",
  photoUrl: null,
  playGamesOrganized: 3,
};

test("the organizer's Whistle opens their conversation, not their User Card", async (t) => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    React,
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const { render, fireEvent, cleanup } = await import("@testing-library/react");
  t.after(() => {
    cleanup();
    dom.window.close();
  });
  await changeInterfaceLanguage("en", { explicit: false });
  await setInterfaceProduct("play");
  const strip = (whistleViewer?: string) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(PlayOrganizerStrip, {
        creator,
        whistleViewer,
        CreatorCard: () => React.createElement("p", null, "user card"),
        CreatorWhistle: ({ onClose }) =>
          React.createElement("button", { type: "button", onClick: onClose }, "whistle sheet"),
      }),
    );
  const view = render(strip("ana"));
  fireEvent.click(view.getByRole("button", { name: "Whistle" }));
  assert.ok(view.getByText("whistle sheet"));
  assert.equal(view.queryByText("user card"), null);
  fireEvent.click(view.getByText("whistle sheet"));
  assert.equal(view.queryByText("whistle sheet"), null);
  fireEvent.click(view.getByRole("button", { name: /Sample Keeper/ }));
  assert.ok(view.getByText("user card"));
  for (const viewer of ["keeper", undefined]) {
    view.rerender(strip(viewer));
    assert.equal(view.queryByRole("button", { name: "Whistle" }), null);
  }
});
