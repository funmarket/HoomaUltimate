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

test("Create Game referee choices keep the HOOMA Referee list when that path is chosen again", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const previousFetch = Object.getOwnPropertyDescriptor(globalThis, "fetch");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  // The opted-in referee directory is the only endpoint this path reads.
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    writable: true,
    value: async (input: string | URL | Request) => {
      const url = String(input);
      const body = url.includes("/profiles/directory/referees")
        ? {
            items: [{ username: "ref_one", displayName: "Ref One", photoUrl: null }],
            nextCursor: null,
          }
        : { items: [] };
      return new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    },
  });
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PlayCreateRefereeField } =
      await import("../packages/frontend/src/events/PlayCreateRefereeField.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PlayCreateRefereeField, { busy: false, repeating: false }),
      ),
    );
    const hoomaPath = () =>
      [
        ...view.container.querySelectorAll<HTMLButtonElement>(".play-referee-select__paths button"),
      ].find((b) => b.textContent === "HOOMA Referee")!;
    const directoryRows = () =>
      [
        ...view.container.querySelectorAll<HTMLButtonElement>(".play-referee-select__list button"),
      ].map((b) => b.textContent);

    fireEvent.click(hoomaPath());
    await waitFor(() => assert.ok(directoryRows().some((text) => text?.includes("Ref One"))));

    // Choosing the path that is already open must keep the loaded list, not empty it.
    fireEvent.click(hoomaPath());
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(
      directoryRows().some((text) => text?.includes("Ref One")),
      "the referee directory list stays after HOOMA Referee is chosen again",
    );

    cleanup();
  } finally {
    for (const key of keys) {
      const descriptor = previous.get(key);
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as Record<string, unknown>)[key];
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else delete (globalThis as Record<string, unknown>).React;
    if (previousFetch) Object.defineProperty(globalThis, "fetch", previousFetch);
    else delete (globalThis as Record<string, unknown>).fetch;
  }
});
