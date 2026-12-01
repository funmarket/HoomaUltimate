import assert from "node:assert/strict";
import test from "node:test";

test("a delayed Pitch quote cannot restore a reservation cancelled by a newer search", async () => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch?date=2030-06-12",
  });
  const globalKeys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "FormData",
  ];
  const previous = new Map(
    globalKeys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  let quoteStarted!: () => void;
  let resolveQuote!: (response: Response) => void;
  const quoteRequest = new Promise<void>((resolve) => (quoteStarted = resolve));
  let searchCount = 0;
  for (const key of globalKeys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/pitch/search")) {
      searchCount += 1;
      return Response.json({ items: [availableSlot], nextCursor: null });
    }
    if (url.pathname.endsWith("/resources/field-1/quote")) {
      quoteStarted();
      return new Promise<Response>((resolve) => (resolveQuote = resolve));
    }
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { BrowserRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchPage } = await import("../packages/frontend/src/pitch/PitchPage.tsx");
    const view = render(
      React.createElement(
        BrowserRouter,
        null,
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(PitchPage),
        ),
      ),
    );

    fireEvent.click(await view.findByRole("button", { name: "Reserve this time" }));
    await quoteRequest;
    fireEvent.change(view.getByLabelText("Location or Houma"), { target: { value: "Sfax" } });
    fireEvent.click(view.getByRole("button", { name: "Find available fields" }));
    await waitFor(() => assert.equal(searchCount, 2));
    resolveQuote(
      Response.json({
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: availableSlot.startsAt,
        endsAt: availableSlot.endsAt,
        durationMinutes: 60,
        amountMinor: 5000,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(view.queryByRole("heading", { name: "Confirm this field reservation" }), null);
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

const availableSlot = {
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
  hourlyRateMinor: 5000,
  currency: "TND",
  place: {
    id: "place-1",
    slug: "north-field",
    name: "North field",
    address: "10 Field Road",
    city: "Tunis",
    houma: "Centre",
    latitude: 36.8,
    longitude: 10.18,
    submissionOrigin: "OWNER",
  },
};
