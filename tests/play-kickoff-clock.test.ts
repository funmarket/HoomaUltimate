import assert from "node:assert/strict";
import test from "node:test";
import { act, renderHook } from "@testing-library/react";
import { JSDOM } from "jsdom";
import { usePlayKickoffClock } from "../packages/frontend/src/events/usePlayKickoffClock.js";

test("an open Play surface updates at each kickoff without polling", (t) => {
  const dom = new JSDOM("");
  t.mock.method(dom.window, "setTimeout", (callback, delay) => setTimeout(callback, delay));
  t.mock.method(dom.window, "clearTimeout", (id) => clearTimeout(id));
  const startsAt = new Date("2030-03-04T10:00:00.000Z").getTime();
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: startsAt - 100 });
  const previousWindow = globalThis.window;
  const previousDocument = globalThis.document;
  Object.assign(globalThis, { window: dom.window, document: dom.window.document });
  try {
    const games = [
      { startsAt: new Date(startsAt).toISOString() },
      {
        startsAt: new Date(startsAt + 50).toISOString(),
      },
    ];
    const view = renderHook(() => usePlayKickoffClock(games));
    assert.equal(view.result.current, startsAt - 100);
    act(() => t.mock.timers.tick(99));
    assert.equal(view.result.current, startsAt - 100);
    act(() => t.mock.timers.tick(1));
    assert.equal(view.result.current, startsAt);
    act(() => t.mock.timers.tick(50));
    assert.equal(view.result.current, startsAt + 50);
    view.unmount();
  } finally {
    Object.assign(globalThis, { window: previousWindow, document: previousDocument });
    dom.window.close();
  }
});
