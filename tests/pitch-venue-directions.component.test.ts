import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type * as TestingLibrary from "@testing-library/react";

type Scenario = { readonly routingAvailable: boolean; readonly signedIn: boolean };

async function withDirections(
  scenario: Scenario,
  run: (ctx: {
    testing: typeof TestingLibrary;
    view: ReturnType<typeof TestingLibrary.render>;
    paths: string[];
  }) => Promise<void>,
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/place-1",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const paths: string[] = [];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    paths.push(path);
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    if (path.endsWith("/directions-venue")) {
      return json({
        coordinates: { latitude: 36.8, longitude: 10.18 },
        label: "Arena",
        address: "1 Rue Habib",
        routingAvailable: scenario.routingAvailable,
      });
    }
    if (path === "/api/public/v1/auth/session") {
      return json(scenario.signedIn ? { id: "u1", communities: [] } : null);
    }
    return json({});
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
    const { PitchVenueDirections } =
      await import("../packages/frontend/src/pitch/PitchVenueDirections.tsx");
    const view = testing.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchVenueDirections, { placeId: "place-1" }),
      ),
    );
    await run({ testing, view, paths });
  } finally {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
}

const venueReads = (paths: string[]) => paths.filter((path) => path.endsWith("/directions-venue"));

test("nothing is read until the venue map control is opened", async () => {
  await withDirections({ routingAvailable: false, signedIn: false }, async ({ view, paths }) => {
    assert.ok(view.getByText("Venue map and directions"));
    assert.deepEqual(paths, []);
  });
});

test("while routing is inactive the venue and OpenStreetMap link show and no session probe runs", async () => {
  await withDirections(
    { routingAvailable: false, signedIn: true },
    async ({ testing, view, paths }) => {
      testing.fireEvent.click(view.getByText("Venue map and directions"));
      const details = view.container.querySelector("details")!;
      details.open = true;
      testing.fireEvent(details, new (globalThis.Event as typeof Event)("toggle"));
      await testing.waitFor(() => assert.ok(view.getByText("Open venue in OpenStreetMap")));
      assert.ok(view.getByText("Driving directions are currently unavailable."));
      assert.equal(view.queryByText(/Use my location/), null);
      assert.equal(venueReads(paths).length, 1);
      assert.ok(!paths.includes("/api/public/v1/auth/session"));
    },
  );
});

test("a guest is never offered the GPS journey even when routing is enabled", async () => {
  await withDirections({ routingAvailable: true, signedIn: false }, async ({ testing, view }) => {
    const details = view.container.querySelector("details")!;
    details.open = true;
    testing.fireEvent(details, new (globalThis.Event as typeof Event)("toggle"));
    await testing.waitFor(() => assert.ok(view.getByText("Open venue in OpenStreetMap")));
    assert.equal(view.queryByText(/Use my location/), null);
    assert.ok(view.getByText("Driving directions are currently unavailable."));
  });
});

test("a signed-in viewer is offered the GPS journey when routing is enabled", async () => {
  await withDirections({ routingAvailable: true, signedIn: true }, async ({ testing, view }) => {
    const details = view.container.querySelector("details")!;
    details.open = true;
    testing.fireEvent(details, new (globalThis.Event as typeof Event)("toggle"));
    await testing.waitFor(() =>
      assert.ok(view.getByRole("button", { name: "Use my location for driving directions" })),
    );
  });
});
