import assert from "node:assert/strict";
import test from "node:test";

test("a changed quote is shown for explicit confirmation before a new booking request", async () => {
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
  const bookingRequests: Array<Record<string, unknown>> = [];
  let quoteCount = 0;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session"))
      return Response.json({ id: "account-a" });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [slot], nextCursor: null });
    if (url.pathname.endsWith("/resources/field-1/quote")) {
      quoteCount += 1;
      return Response.json(quote(quoteCount === 1 ? 5000 : 7000));
    }
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingRequests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      if (bookingRequests.length === 1) {
        return Response.json(
          { error: { code: "PITCH_BOOKING_PRICE_CHANGED", message: "The price changed" } },
          { status: 409 },
        );
      }
      return Response.json({ id: "booking-1" }, { status: 201 });
    }
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;

  for (const key of globalKeys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }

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
    fireEvent.change(await view.findByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });
    fireEvent.click(await view.findByRole("button", { name: "Reserve with Cash" }));
    await waitFor(() => assert.equal(quoteCount, 2));
    assert.equal(bookingRequests.length, 1, "the changed quote must not submit automatically");
    assert.equal(bookingRequests[0]?.expectedAmountMinor, 5000);
    assert.equal(bookingRequests[0]?.expectedCurrency, "TND");
    assert.match(view.getByText(/Total for 60 minutes/).parentElement?.textContent ?? "", /7.*TND/);
    assert.ok(view.getByText(/the price changed/i));

    fireEvent.change(view.getByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });

    fireEvent.click(view.getByRole("button", { name: "Reserve with Cash" }));
    await waitFor(() => assert.equal(bookingRequests.length, 2));
    assert.equal(bookingRequests[1]?.expectedAmountMinor, 7000);
    assert.equal(bookingRequests[1]?.expectedCurrency, "TND");
    assert.notEqual(bookingRequests[1]?.idempotencyKey, bookingRequests[0]?.idempotencyKey);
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

const quote = (amountMinor: number) => ({
  placeId: "place-1",
  resourceId: "field-1",
  startsAt: slot.startsAt,
  endsAt: slot.endsAt,
  durationMinutes: 60,
  amountMinor,
  currency: "TND",
  countryCode: "TN",
  timeZone: "Africa/Tunis",
});

const slot = {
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
