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

const message = (id: string, minute: number) => ({
  id,
  userId: "u1",
  body: `body ${id}`,
  createdAt: `2026-06-01T12:${String(minute).padStart(2, "0")}:00.000Z`,
  author: { displayName: "Player", username: "player" },
});

test("Match Whistle loads older history by cursor and keeps it through a refresh", async () => {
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
  dom.window.HTMLElement.prototype.scrollTo = () => {};
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const rtl = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { TeamGameMatchWhistlePanel } =
    await import("../packages/frontend/src/teams/TeamGameMatchWhistlePanel.js");

  const cursors: Array<string | null> = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    assert.equal(url.pathname, "/api/v1/teams/games/g1/match-whistle");
    const cursor = url.searchParams.get("cursor");
    cursors.push(cursor);
    const window = { opensAt: "2026-06-01T06:00:00.000Z", closesAt: "2026-06-01T20:00:00.000Z" };
    return cursor
      ? json({ ...window, messages: [message("m1", 1)], nextCursor: null })
      : json({ ...window, messages: [message("m2", 2), message("m3", 3)], nextCursor: "c1" });
  }) as typeof fetch;

  const view = rtl.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(TeamGameMatchWhistlePanel, { gameId: "g1" }),
    ),
  );
  assert.deepEqual(cursors, []);
  const trigger = view.getByRole("button", { name: "Match Whistle" });
  assert.equal(trigger.getAttribute("aria-expanded"), "false");
  rtl.fireEvent.click(trigger);
  await view.findByText("body m3");
  assert.equal(view.queryByText("body m1"), null);
  rtl.fireEvent.click(await view.findByRole("button", { name: /older/i }));
  await view.findByText("body m1");
  rtl.fireEvent.click(view.getByRole("button", { name: "Refresh" }));
  await view.findByText("body m3");
  // Refresh merged the newest page without dropping the loaded older message or duplicating others.
  assert.ok(view.getByText("body m1"));
  assert.equal(view.getAllByText("body m2").length, 1);
  assert.equal(view.queryByRole("button", { name: /older/i }), null);
  assert.deepEqual(cursors, [null, "c1", null]);
  assert.equal(trigger.getAttribute("aria-expanded"), "true");
  rtl.fireEvent.click(view.getByRole("button", { name: "Close Whistle" }));
  assert.equal(view.queryByRole("log"), null);
  assert.equal(document.activeElement, trigger);
  rtl.cleanup();
});
