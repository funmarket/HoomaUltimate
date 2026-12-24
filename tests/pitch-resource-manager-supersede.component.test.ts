import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const field = (placeId: string, name: string) => ({
  id: `${placeId}-field`,
  name,
  placeId,
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  baseRateMinor: null,
  currency: null,
  archivedAt: null,
});

test("a superseded field-list read never overwrites the current venue's shared fields", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-a",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  let releaseA: () => void = () => undefined;
  const slowA = new Promise<void>((resolve) => {
    releaseA = resolve;
  });
  const json = (body: unknown) =>
    new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/place-a/resources")) {
      await slowA;
      return json([field("place-a", "Old venue field")]);
    }
    return json([field("place-b", "Current venue field")]);
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider, useHoomaFrontend } =
      await import("../packages/frontend/src/context.tsx");
    const { createPitchApi } = await import("../packages/frontend/src/pitch/api.ts");
    const { usePitchOwnerOperations } =
      await import("../packages/frontend/src/pitch/usePitchOwnerOperations.ts");
    // Probe over the production hook that owns Manage Pitch's shared field list.
    function Probe({ placeId }: { placeId: string }) {
      const { transport, protectedError } = useHoomaFrontend();
      const api = React.useMemo(() => createPitchApi(transport), [transport]);
      const { resources } = usePitchOwnerOperations(api, placeId, true, protectedError);
      return React.createElement(
        "ul",
        null,
        (resources ?? []).map((item) => React.createElement("li", { key: item.id }, item.name)),
      );
    }
    const element = (placeId: string) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(Probe, { placeId }),
      );
    const view = render(element("place-a"));
    view.rerender(element("place-b"));
    await waitFor(() => assert.ok(view.queryByText("Current venue field")));
    releaseA();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.ok(!view.queryByText("Old venue field"), "stale venue fields must not render");
    cleanup();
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
