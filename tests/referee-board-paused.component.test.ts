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

test("A paused Board renders and invokes its supplied Resume control", async () => {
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
  const { render, fireEvent, cleanup } = await import("@testing-library/react");
  const { RefereeBoardCard } =
    await import("../packages/frontend/dist/officiating/RefereeBoardCard.js");
  let resumes = 0;
  try {
    const screen = render(
      React.createElement(RefereeBoardCard, {
        home: { name: "Home", badgeUrl: null, score: 1 },
        away: { name: "Away", badgeUrl: null, score: 0 },
        phaseLabel: "PAUSED",
        live: false,
        paused: true,
        clockLabel: "12:34",
        stoppage: null,
        events: [],
        clockControl: React.createElement(
          "button",
          { type: "button", onClick: () => resumes++ },
          "Resume match",
        ),
      }),
    );
    const resume = screen.getByRole("button", { name: "Resume match" });
    assert.equal(resume.hasAttribute("disabled"), false);
    fireEvent.click(resume);
    assert.equal(resumes, 1);
    assert.equal(screen.queryByRole("button", { name: "Goal" }), null);
  } finally {
    cleanup();
    dom.window.close();
  }
});
