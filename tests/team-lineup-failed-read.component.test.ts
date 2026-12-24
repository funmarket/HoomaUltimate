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

test("a failed current-lineup read blocks the board until a successful retry; a confirmed empty lineup stays editable", async () => {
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
  const { cleanup, fireEvent, render } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { TeamLineupManager } =
    await import("../packages/frontend/src/teams/TeamLineupManager.tsx");

  const team = {
    id: "t1",
    name: "Alpha FC",
    players: [],
    responsibilities: [],
  } as never;
  const original = globalThis.fetch;
  globalThis.fetch = async () => new Response("{}", { status: 404 });
  let reads = 0;
  let outcome: "fail" | "empty" = "fail";
  const api = {
    currentLineup: async () => {
      reads += 1;
      if (outcome === "fail") throw new Error("Lineup service down");
      return null;
    },
    saveCurrentLineup: async () => {
      throw new Error("must not save");
    },
  };
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(TeamLineupManager, { api, team, onRun: async () => undefined }),
      ),
    );
    await view.findByText("Lineup service down");
    assert.ok(!view.queryByText("Save draft"));
    assert.ok(!view.queryByText("Publish lineup"));

    outcome = "empty";
    fireEvent.click(view.getByText("Try again"));
    await view.findByText("Save draft");
    assert.equal(reads, 2);
    assert.ok(!view.queryByText("Lineup service down"));
  } finally {
    globalThis.fetch = original;
    cleanup();
  }
});
