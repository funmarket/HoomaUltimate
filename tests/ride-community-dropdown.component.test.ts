// "Share with" is a closed dropdown: it names what is chosen and lists the communities when opened.
import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("the communities sit in a closed dropdown that names the chosen ones", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const testing = await import("@testing-library/react");
    const { RideCommunityChoices } =
      await import("../packages/frontend/src/rides/RideCommunityChoices.tsx");
    const communities = [
      { id: "a", name: "Raiders" },
      { id: "b", name: "Cycling", kind: "ATHLETES" as const },
    ];
    let chosen: string[] = [];
    const tree = () =>
      React.createElement(RideCommunityChoices, {
        communities,
        selected: chosen,
        onChange: (ids: string[]) => void (chosen = ids),
        disabled: false,
      });
    const view = testing.render(tree());
    const dropdown = view.container.querySelector("details")!;
    const summary = dropdown.querySelector("summary")!;
    assert.equal(dropdown.open, false);
    assert.doesNotMatch(summary.textContent!, /Raiders|Cycling/);
    assert.equal(dropdown.querySelectorAll('input[type="checkbox"]').length, 2);
    assert.equal(summary.textContent, "Choose groups");
    assert.deepEqual(
      [...dropdown.querySelectorAll("label")].map((label) => label.textContent?.trim()),
      ["Raiders · HOOMA", "Cycling · Squad"],
    );
    testing.fireEvent.click(view.getAllByRole("checkbox")[0]!);
    assert.deepEqual(chosen, ["hooma:a"]);
    view.rerender(tree());
    assert.equal(summary.textContent, "Raiders");
    testing.fireEvent.click(view.getAllByRole("checkbox")[1]!);
    assert.deepEqual(chosen, ["hooma:a", "athletes:b"]);
    testing.cleanup();
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
