import assert from "node:assert/strict";
import test from "node:test";
for (const [name, originallySelectedMinutes, quoteMinutes, changedTimeZone] of [
  ["reaches quote review without submitting a booking", 60, 60, false],
  ["rejects a shorter slot returned by search after signing in", 90, 60, false],
  ["rejects a mismatched quote for the selected slot", 60, 90, false],
  ["rejects a changed venue timezone even at the same UTC offset", 60, 60, true],
] as const) {
  test(`calendar intent ${name}`, async () => {
    const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
      url:
        "http://localhost/pitch?" +
        new URLSearchParams({
          calendarIntent: "1",
          placeId: "place-1",
          date: "2030-06-12",
          bookResource: "field-1",
          bookStartsAt: availableSlot.startsAt,
          bookEndsAt:
            originallySelectedMinutes === 60 ? availableSlot.endsAt : "2030-06-12T19:30:00.000Z",
          bookDurationMinutes: String(originallySelectedMinutes),
          bookTimeZone: changedTimeZone ? "Europe/London" : "Africa/Tunis",
        }),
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
    let resolveQuote!: (response: Response) => void;
    let quoteCount = 0;
    for (const key of globalKeys) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value: (dom.window as unknown as Record<string, unknown>)[key],
      });
    }
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = new URL(String(input));
      if (url.pathname.endsWith("/auth/session")) return Response.json({ id: "customer" });
      if (url.pathname.endsWith("/bookings")) throw new Error("Must not submit automatically");
      if (url.pathname.endsWith("/pitch/search")) {
        return Response.json({ items: [availableSlot], nextCursor: null });
      }
      if (url.pathname.endsWith("/resources/field-1/quote")) {
        quoteCount += 1;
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
      const { cleanup, fireEvent, render, waitFor, within } =
        await import("@testing-library/react");
      const { BrowserRouter, Route, Routes } = await import("react-router-dom");
      const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
      const { PitchPage } = await import("../packages/frontend/src/pitch/PitchPage.tsx");
      const view = render(
        React.createElement(
          BrowserRouter,
          null,
          React.createElement(
            HoomaFrontendProvider,
            { transport: { baseUrl: "http://localhost" } },
            React.createElement(
              Routes,
              null,
              React.createElement(Route, {
                path: "/pitch",
                element: React.createElement(PitchPage),
              }),
              React.createElement(Route, {
                path: "/pitch/:placeId",
                element: React.createElement("div", null, "Venue details"),
              }),
            ),
          ),
        ),
      );

      if (originallySelectedMinutes !== 60 || changedTimeZone) {
        await view.findByText(/no longer available/);
        assert.equal(quoteCount, 0);
        assert.ok(view.getByRole("link", { name: "Choose another time" }));
        cleanup();
        return;
      }

      await waitFor(() => assert.ok(resolveQuote));
      resolveQuote(
        Response.json({
          placeId: "place-1",
          resourceId: "field-1",
          startsAt: availableSlot.startsAt,
          endsAt: quoteMinutes === 60 ? availableSlot.endsAt : "2030-06-12T19:30:00.000Z",
          durationMinutes: quoteMinutes,
          amountMinor: 5000,
          currency: "TND",
          countryCode: "TN",
          timeZone: "Africa/Tunis",
        }),
      );
      await new Promise((resolve) => setTimeout(resolve, 0));
      if (quoteMinutes === 60) {
        await view.findByRole("heading", { name: "Confirm this field reservation" });
        const steps = within(view.getByRole("list", { name: "Reservation steps" }));
        assert.equal(steps.getByText("Confirm").getAttribute("aria-current"), "step");
        assert.ok(view.getByRole("link", { name: "My bookings" }));
        assert.equal(view.queryByRole("link", { name: "Add a Pitch" }), null);
        assert.equal(view.queryByRole("link", { name: "View venue details" }), null);
        const methods = within(view.getByRole("group", { name: "Payment arrangement" }));
        const phone = methods.getByRole("radio", { name: "Payment by phone" }) as HTMLInputElement;
        assert.equal(phone.checked, false);
        fireEvent.click(phone);
        assert.equal(phone.checked, true);
        assert.ok(view.getByRole("button", { name: "Confirm reservation" }));
        assert.equal(view.getAllByText("Choose another time").length, 1);
        fireEvent.click(view.getByRole("button", { name: "Choose another time" }));
        await view.findByText("Venue details");
        assert.equal(dom.window.location.pathname, "/pitch/place-1");
      } else {
        await view.findByText(/no longer available/);
        assert.equal(view.queryByRole("heading", { name: "Confirm this field reservation" }), null);
      }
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
}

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
    directorySource: "OWNER",
    hasActiveVerifiedOwnership: true,
  },
};
