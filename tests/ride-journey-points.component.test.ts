// The start and stops on the Ride map: read only for the driver and accepted passengers, and gone at
// once when the viewer may no longer see them.
import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("stops are asked for only by an authorized viewer, keep their number, and leave with the right", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const key of ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"])
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  const { cleanup, renderHook, waitFor } = await import("@testing-library/react");
  const { createRideApi } = await import("../packages/frontend/src/rides/api");
  const { useJourneyPoints } =
    await import("../packages/frontend/src/rides/offer-detail/useJourneyPoints");
  const originalFetch = globalThis.fetch;
  const asked: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    asked.push(new URL(String(input)).pathname);
    const stop = { placeId: null, longitude: 10.1 };
    return new Response(
      JSON.stringify({
        items: [
          { ...stop, sequence: 0, areaLabel: "Lac 2", latitude: null, longitude: null },
          { ...stop, sequence: 1, areaLabel: "Bardo", latitude: 36.81 },
        ],
      }),
      { headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  try {
    const api = createRideApi({ baseUrl: "http://api.test" });
    const origin = { label: "Home", latitude: 36.9, longitude: 10.3 };
    const view = renderHook(
      ({ allowed }: { allowed: boolean }) =>
        useJourneyPoints({
          api,
          offerId: "o1",
          origin: allowed ? origin : null,
          readStops: allowed,
          refreshToken: 0,
        }),
      { initialProps: { allowed: false } },
    );
    assert.deepEqual(view.result.current, []);
    assert.deepEqual(asked, []);
    view.rerender({ allowed: true });
    await waitFor(() => assert.equal(view.result.current.length, 2));
    assert.ok(asked.every((path) => path.endsWith("/offers/o1/stops")));
    assert.deepEqual(view.result.current, [
      { label: "Start", latitude: 36.9, longitude: 10.3 },
      { label: "Stop 2: Bardo", latitude: 36.81, longitude: 10.1, stopNumber: 2 },
    ]);
    view.rerender({ allowed: false });
    assert.deepEqual(view.result.current, []);
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
