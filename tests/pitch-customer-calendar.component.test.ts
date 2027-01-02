import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

test("customer calendar displays the complete live day schedule and links only available slots to booking", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/place-a",
  });
  const globals = [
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
    globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of globals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const { pitchCalendarMonth, pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  const date = pitchCalendarToday("Africa/Tunis");
  const month = pitchCalendarMonth(date);
  const params: string[] = [];
  let malformedQuote = false;
  const startsAt = `${date}T09:00:00.000Z`;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    params.push(url.pathname + url.search);
    if (url.pathname.endsWith("/calendar/month")) {
      return Response.json({
        resourceId: "field-a",
        resourceName: "Field A · 5v5",
        month,
        timeZone: "Africa/Tunis",
        days: [{ date, status: "AVAILABLE", availableCount: 1 }],
      });
    }
    if (url.pathname.endsWith("/calendar/day")) {
      return Response.json({
        resourceId: "field-a",
        resourceName: "Field A · 5v5",
        date,
        timeZone: "Africa/Tunis",
        slots: [
          {
            status: "OCCUPIED",
            startsAt: `${date}T08:00:00.000Z`,
            endsAt: `${date}T09:00:00.000Z`,
            localStart: "09:00",
            localEnd: "10:00",
            durationMinutes: 60,
          },
          {
            status: "AVAILABLE",
            startsAt,
            endsAt: `${date}T10:00:00.000Z`,
            localStart: "10:00",
            localEnd: "11:00",
            durationMinutes: 60,
            hourlyRateMinor: 35_000,
            slotPriceMinor: 35_000,
            currency: "TND",
          },
        ],
      });
    }
    if (url.pathname.endsWith("/quote")) {
      if (malformedQuote) return Response.json({});
      return Response.json({
        placeId: "place-a",
        resourceId: "field-a",
        startsAt,
        endsAt: `${date}T10:00:00.000Z`,
        durationMinutes: 60,
        amountMinor: 35_000,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      });
    }
    return Response.json({});
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider: FrontendProvider } =
    await import("../packages/frontend/src/context.tsx");
  const HoomaFrontendProvider = (props: React.ComponentProps<typeof FrontendProvider>) =>
    React.createElement(MemoryRouter, null, React.createElement(FrontendProvider, props));
  const { PitchPlaceAvailability } =
    await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(PitchPlaceAvailability, {
        placeId: "place-a",
        placeName: "Venue A",
        timeZone: "Africa/Tunis",
        resources: [{ resourceId: "field-a", name: "Field A · 5v5" }],
      }),
    ),
  );

  try {
    await view.findByRole("region", { name: "Reserve a Pitch" });
    assert.ok(await view.findByText("Reserved"));
    assert.ok(await view.findByText("Times shown in venue time · Africa/Tunis"));
    assert.ok(await view.findByText(/Hourly rate:.*TND \/ hour/));
    assert.ok(await view.findByText(/Slot total:.*TND/));
    const reserve = await view.findByRole("button", { name: "SCORE UR SPOT →" });
    assert.equal(
      view.getByRole("combobox", { name: "Select field" }).hasAttribute("disabled"),
      true,
    );
    await waitFor(() =>
      assert.ok(params.some((value) => value.includes(`/calendar/month?month=${month}`))),
    );
    assert.equal(
      params.some((value) => value.includes("/quote") || value.includes("/bookings")),
      false,
      "browsing the calendar must not price or reserve anything",
    );
    fireEvent.click(reserve);
    const sheet = await view.findByRole("dialog");
    assert.match(sheet.textContent ?? "", /10:00–11:00/);
    await waitFor(() =>
      assert.ok(
        params.some((value) => value.includes("/place-a/resources/field-a/quote")),
        "the card requests a server quote for the chosen field",
      ),
    );
    assert.equal(
      params.some((value) => value.endsWith("/bookings") || value.includes("/bookings?")),
      false,
      "opening the card must not create a reservation",
    );
    assert.ok(await view.findByText(/Total for 60 minutes:/));
    fireEvent.click(view.getByRole("button", { name: "Choose another time" }));
    assert.equal(view.queryByRole("dialog"), null);

    malformedQuote = true;
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    await waitFor(() =>
      assert.match(
        view.getByRole("alert").textContent ?? "",
        /Unable to confirm the current price/,
      ),
    );
    assert.ok(view.getByRole("dialog"));
    assert.equal(view.queryByRole("button", { name: "Reserve with Cash" }), null);
    assert.equal(view.queryByRole("button", { name: "Confirm free reservation" }), null);
    fireEvent.click(view.getByRole("button", { name: "Choose another time" }));
    assert.equal(view.queryByRole("dialog"), null);
    assert.equal(
      params.some((value) => value.endsWith("/bookings")),
      false,
    );
    assert.equal(
      params.some((value) => value.includes("/pitch/search")),
      false,
    );
    assert.ok(params.some((value) => value.includes("/calendar/day?date=")));
  } finally {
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
});
