import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

test("customer calendar shows only available times, then starts the existing booking handoff for the selected time", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-07T06:00:00Z") });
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
  const { pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  const date = pitchCalendarToday("Africa/Tunis");
  const params: string[] = [];
  const startsAt = `${date}T09:00:00.000Z`;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    params.push(url.pathname + url.search);
    if (url.pathname.endsWith("/availability"))
      return Response.json({
        resourceId: "field-a",
        resourceName: "Field A · 5v5",
        timeZone: "Africa/Tunis",
        slotDurationMinutes: 60,
        bookable: true,
        unavailableReason: null,
        days: Array.from({ length: 7 }, (_, i) => ({
          date: new Date(Date.parse(date + "T12:00Z") + i * 86400000).toISOString().slice(0, 10),
          slots:
            i === 0
              ? [
                  {
                    startsAt,
                    endsAt: `${date}T10:00:00.000Z`,
                    localStart: "10:00",
                    localEnd: "11:00",
                    durationMinutes: 60,
                    hourlyRateMinor: 80000,
                    slotPriceMinor: 80000,
                    currency: "TND",
                  },
                ]
              : [],
        })),
      });
    return Response.json({});
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, within } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchPlaceAvailability } =
    await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(PitchPlaceAvailability, {
        placeId: "place-a",
        timeZone: "Africa/Tunis",
        resources: [
          {
            resourceId: "field-a",
            name: "Field A · 5v5",
            hasOpeningHours: true,
            hasPrice: true,
          },
        ],
      }),
    ),
  );

  try {
    await view.findByRole("button", { name: "Book a pitch" });
    fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
    await view.findByText("10:00–11:00");
    assert.ok(!view.queryByText("Reserved"), "Reserved times must not render on the public list");
    assert.ok(!view.queryByText("09:00–10:00"), "Occupied time range must not appear");
    assert.equal(view.queryByRole("link", { name: "Next step" }), null);
    assert.equal(
      (view.getByRole("button", { name: "Next step" }) as HTMLButtonElement).disabled,
      true,
    );
    assert.equal(view.queryByText("—"), null);
    fireEvent.click(view.getByRole("button", { name: "Select 10:00–11:00" }));
    assert.ok(await view.findByText("Times shown in venue time · Africa/Tunis"));
    assert.ok(view.getAllByText(/80 TND/).length);
    const reserve = await view.findByRole("link", { name: "Next step" });
    const href = new URL(reserve.getAttribute("href")!, "http://localhost");
    assert.equal(href.pathname, "/pitch");
    assert.equal(href.searchParams.get("placeId"), "place-a");
    assert.equal(href.searchParams.get("date"), date);
    assert.equal(href.searchParams.get("bookResource"), "field-a");
    assert.equal(href.searchParams.get("bookStartsAt"), startsAt);
    assert.equal(href.searchParams.get("fromTime"), "10:00");
    assert.equal(href.searchParams.get("toTime"), "11:00");
    assert.equal(view.queryByRole("combobox", { name: "Select field" }), null);
    assert.ok(params.some((value) => value.includes(`/availability?from=${date}&days=7`)));
    assert.equal(
      params.some((value) => value.includes("/quote") || value.includes("/bookings")),
      false,
    );
    assert.equal(
      params.some((value) => value.includes("/pitch/search")),
      false,
    );
    assert.equal(
      params.some((value) => value.includes("/calendar/")),
      false,
    );
    const week = within(view.getByRole("group", { name: "Choose a rental date" }));
    assert.equal(
      week.getAllByRole("button").length,
      10,
      "Seven date cards plus range and today controls",
    );
    assert.equal(week.getByRole("button", { name: "Previous week" }).textContent?.trim(), "‹");
    assert.equal(week.getByRole("button", { name: "Next week" }).textContent?.trim(), "›");
    fireEvent.click(week.getByRole("button", { name: /Saturday, June 8/ }));
    assert.ok(await view.findByText("No available times. Try later dates."));
    assert.equal(view.queryByRole("link", { name: "Next step" }), null);
    fireEvent.click(week.getByRole("button", { name: /Friday, June 7/ }));
    assert.ok(await view.findByRole("button", { name: "Select 10:00–11:00" }));
    assert.equal(view.queryByRole("link", { name: "Next step" }), null);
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
