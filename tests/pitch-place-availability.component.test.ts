import assert from "node:assert/strict";
import test from "node:test";

test("public Pitch detail shows server availability and resource rates for its exact venue", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/place-1",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(`${url.pathname}${url.search}`);
    return Response.json({ items: [availableSlot()], nextCursor: null });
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
    const { PitchPlaceAvailability } =
      await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchPlaceAvailability, { placeId: "place-1" }),
      ),
    );

    await waitFor(() => assert.ok(view.getByText(/North field/)));
    assert.ok(view.getByText(/12 TND \/ hour/));
    assert.ok(requests[0]?.includes("placeId=place-1"));
    fireEvent.change(view.getByLabelText("Date"), { target: { value: "2030-07-01" } });
    await waitFor(() => assert.ok(requests.some((path) => path.includes("date=2030-07-01"))));
    assert.equal(view.queryByRole("button", { name: /reserve/i }), null);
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

function availableSlot() {
  return {
    resourceId: "field-1",
    resourceName: "North field",
    format: "FIVE_V_FIVE",
    surfaceType: "ARTIFICIAL_TURF",
    environment: "OUTDOOR",
    floodlit: true,
    slotDurationMinutes: 60,
    startsAt: "2030-06-12T18:00:00.000Z",
    endsAt: "2030-06-12T19:00:00.000Z",
    localStart: "18:00",
    localEnd: "19:00",
    timeZone: "Africa/Tunis",
    hourlyRateMinor: 12_000,
    currency: "TND",
    place: {
      id: "place-1",
      slug: "north",
      name: "North Pitch",
      address: "1 Road",
      city: "Tunis",
      houma: "Centre",
      latitude: null,
      longitude: null,
      submissionOrigin: "OWNER",
    },
  };
}
