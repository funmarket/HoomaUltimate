import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("context Whistles load only on the first tap, stay open independently, and close on demand", async () => {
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
  const { act, render, fireEvent, within, cleanup } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { HoomaWhistleBoard, TeamRoomWhistleBoard } =
    await import("../packages/frontend/src/whistle/HoomaWhistleBoard.js");
  const seen: string[] = [];
  const previousFetch = globalThis.fetch;
  globalThis.fetch = (async (url: RequestInfo | URL) => {
    const path = new URL(String(url)).pathname;
    seen.push(path);
    const good = !path.includes("/blocked");
    return new Response(
      JSON.stringify(
        good
          ? {
              items: [],
              remainingToday: 33,
              dailyLimit: 33,
              resetsAt: new Date(Date.now() + 60_000).toISOString(),
              nextCursor: null,
            }
          : { error: { code: "TEAM_ROOM_SUSPENDED", message: "Team Room unavailable" } },
      ),
      { status: good ? 200 : 403, headers: { "Content-Type": "application/json" } },
    );
  }) as typeof fetch;
  const transport = { baseUrl: "https://whistle.test" };
  const tree = () =>
    React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(
        "div",
        { "data-testid": "one" },
        React.createElement(HoomaWhistleBoard, { communityId: "community" }),
      ),
      React.createElement(
        "div",
        { "data-testid": "two" },
        React.createElement(TeamRoomWhistleBoard, { teamId: "blocked" }),
      ),
    );
  try {
    const screen = render(tree());
    const first = within(screen.getByTestId("one"));
    const second = within(screen.getByTestId("two"));
    const firstTrigger = first.getByRole("button", { name: "Whistle Board" });
    const secondTrigger = second.getByRole("button", { name: "Whistle Board" });
    assert.equal(firstTrigger.getAttribute("aria-expanded"), "false");
    assert.deepEqual(seen, []);
    await act(async () => {
      fireEvent.click(firstTrigger);
    });
    assert.ok(first.getByRole("log"));
    await act(async () => {
      fireEvent.click(secondTrigger);
    });
    assert.ok(first.getByRole("log"));
    assert.equal(second.queryByRole("log"), null, "refused board never renders its history");
    assert.equal(
      secondTrigger.getAttribute("aria-expanded"),
      "true",
      "refusal leaves the shell open",
    );
    screen.rerender(tree());
    assert.equal(firstTrigger.getAttribute("aria-expanded"), "true");
    assert.deepEqual(seen, [
      "/api/v1/whistles/contexts/COMMUNITY/community",
      "/api/v1/whistles/contexts/TEAM/blocked",
    ]);
    fireEvent.click(first.getByRole("button", { name: "Close Whistle" }));
    assert.equal(first.queryByRole("log"), null);
    assert.equal(firstTrigger.getAttribute("aria-expanded"), "false");
    assert.ok(document.activeElement === firstTrigger);
    assert.equal(secondTrigger.getAttribute("aria-expanded"), "true");
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    dom.window.close();
  }
});
