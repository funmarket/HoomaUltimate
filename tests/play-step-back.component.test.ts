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

test("Create Match uses canonical back and returns to the previous step before exiting", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/events/new",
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
    HTMLInputElement: dom.window.HTMLInputElement,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { render, cleanup, fireEvent, act, waitFor } = await import("@testing-library/react");
  const { PlayStep, PlayStepFlow } =
    await import("../packages/frontend/src/events/PlayStepFlow.js");
  const { dismissTopDismissibleLayer } =
    await import("../packages/frontend/src/navigation/dismissible-layers.js");
  let exits = 0;
  try {
    await (await import("@hooma/ui")).setInterfaceProduct("play");
    const view = render(
      React.createElement(PlayStepFlow, {
        publish: React.createElement("button", null, "Publish"),
        onExit: () => exits++,
        children: [
          React.createElement(PlayStep, {
            key: "a",
            id: "a",
            title: "First",
            children: React.createElement("input", { defaultValue: "kept" }),
          }),
          React.createElement(PlayStep, {
            key: "b",
            id: "b",
            title: "Second",
            children: React.createElement("p", null, "Second content"),
          }),
        ],
      }),
    );
    const back = view.getByRole("button", { name: "Back" });
    assert.ok(back.classList.contains("hooma-back-control"));
    fireEvent.click(view.getByRole("button", { name: "Second" }));
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "Second" })));
    act(() => assert.equal(dismissTopDismissibleLayer(), true));
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "First" })));
    assert.equal((view.getByRole("textbox") as HTMLInputElement).value, "kept");
    assert.equal(exits, 0);
    assert.equal(dismissTopDismissibleLayer(), false);
    fireEvent.click(back);
    assert.equal(exits, 1);
  } finally {
    cleanup();
    dom.window.close();
  }
});
