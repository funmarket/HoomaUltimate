import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("Pitch management saves venue location through the Places-owned API", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const deviceZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const calls: Array<{ path: string; method: string; body: unknown }> = [];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({
      path: new URL(String(input)).pathname,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    });
    return new Response(JSON.stringify({ countryCode: "TN", timezone: deviceZone }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchVenueLocationEditor } =
      await import("../packages/frontend/src/pitch/PitchVenueLocationEditor.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchVenueLocationEditor, {
          place: { id: "place-1", countryCode: null, timezone: null } as never,
          onSaved: () => undefined,
        }),
      ),
    );
    fireEvent.change(view.getByLabelText(/Country code/), { target: { value: "tn" } });
    assert.equal(calls.length, 0, "a country selection does not silently save a time zone");
    assert.equal((view.getByLabelText(/^Time zone/) as HTMLInputElement).value, "");
    fireEvent.click(view.getByRole("button", { name: `Use device time · ${deviceZone}` }));
    assert.equal((view.getByLabelText(/^Time zone/) as HTMLInputElement).value, deviceZone);
    assert.equal(calls.length, 0, "the suggested device time zone still requires confirmation");
    fireEvent.click(view.getByRole("button", { name: "Save venue location" }));
    await waitFor(() => assert.equal(calls.length, 1));
    await waitFor(() => assert.ok(view.queryByRole("status")));
    assert.deepEqual(calls, [
      {
        path: "/api/v1/places/place-1/venue-location",
        method: "PATCH",
        body: { countryCode: "TN", timezone: deviceZone },
      },
    ]);
    assert.ok(view.getByRole("status").textContent?.includes("saved"));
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
