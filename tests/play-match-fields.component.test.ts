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

test("match details keep a replay without a limit and survive unknown link values", async () => {
  const { window } = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node"] as const)
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (window as unknown as Record<string, unknown>)[key],
    });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { configurable: true, value: React });
  const { cleanup, render } = await import("@testing-library/react");
  const { PlayMatchFields } = await import("../packages/frontend/src/events/PlayMatchFields.tsx");
  const show = (prefill: object) => {
    cleanup();
    const { container } = render(
      React.createElement(PlayMatchFields, {
        prefill: {
          format: "",
          pitchSurface: "",
          skillLevel: "",
          capacity: "",
          isPlayAgain: false,
          ...prefill,
        },
      }),
    );
    const checked = (name: string) =>
      container.querySelector<HTMLInputElement>(`input[name="${name}"]:checked`)?.value;
    return {
      format: checked("format"),
      skill: checked("skillLevel"),
      capacity: container.querySelector<HTMLInputElement>('input[name="capacity"]')!.value,
    };
  };

  assert.equal(show({ format: "SIX_V_SIX", isPlayAgain: true }).capacity, "");
  assert.equal(show({ format: "SIX_V_SIX", isPlayAgain: true, capacity: "9" }).capacity, "9");
  assert.deepEqual(show({ format: "junk", skillLevel: "junk" }), {
    format: "FIVE_V_FIVE",
    skill: "MIXED",
    capacity: "10",
  });
  cleanup();
});
