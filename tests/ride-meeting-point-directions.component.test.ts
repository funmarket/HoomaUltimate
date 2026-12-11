// The participation's directions panel adds no second map of the meeting point the card already
// previews, and a changed meeting-point revision reloads an open panel at once.
import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("an open panel shows no duplicate map and reloads when the meeting point revision changes", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides",
  });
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
  const originalFetch = globalThis.fetch;
  let loads = 0;
  globalThis.fetch = (async () => {
    loads += 1;
    return new Response(
      JSON.stringify({
        coordinates: { latitude: 36.8, longitude: 10.18 },
        label: `Gare ${loads}`,
        address: "",
        routingAvailable: true,
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const testing = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { RideMeetingPointDirections } =
      await import("../packages/frontend/src/rides/RideMeetingPointDirections.tsx");
    const transport = { baseUrl: "http://localhost" };
    const tree = (revision: string) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(RideMeetingPointDirections, { participationId: "p1", revision }),
      );
    const view = testing.render(tree("r1"));
    const details = view.container.querySelector("details") as HTMLDetailsElement;
    details.open = true;
    details.dispatchEvent(new dom.window.Event("toggle"));
    await testing.waitFor(() => assert.ok(view.getByText("Gare 1")));
    assert.equal(loads, 1);
    // The card already previews the point: the panel has no map of its own before a route exists.
    assert.equal(view.container.querySelector("[aria-label='Map preview'], canvas"), null);
    assert.equal(view.queryByText(/preview without background tiles/), null);
    assert.ok(view.getByRole("button", { name: /driving directions/ }));

    view.rerender(tree("r1"));
    assert.equal(loads, 1);
    view.rerender(tree("r2"));
    await testing.waitFor(() => assert.ok(view.getByText("Gare 2")));
    assert.equal(loads, 2);
    assert.equal(details.open, true);
    testing.cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});
