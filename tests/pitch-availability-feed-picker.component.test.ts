import assert from "node:assert/strict";
import test from "node:test";

test("picker loads only when opened, uses seven dates from today, selects one priced slot and navigates empty weeks", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-07T06:00Z") });
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<html><body></body></html>", { url: "http://localhost/pitch/p" });
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "React",
  ];
  const before = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of keys.slice(0, -1))
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: dom.window[key as keyof typeof dom.window],
    });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { configurable: true, value: React });
  const oldFetch = globalThis.fetch;
  const calls: string[] = [];
  let releaseInitialRead!: () => void;
  const initialRead = new Promise<void>((resolve) => (releaseInitialRead = resolve));
  let refresh = false;
  let unavailableReason: string | null = null;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    calls.push(url.pathname + url.search);
    const from = url.searchParams.get("from")!;
    if (calls.length === 1) await initialRead;
    return Response.json({
      resourceId: "f",
      resourceName: "Field",
      timeZone: "Africa/Tunis",
      slotDurationMinutes: 90,
      bookable: unavailableReason === null,
      unavailableReason,
      days: Array.from({ length: 7 }, (_, i) => ({
        date: new Date(Date.parse(from + "T12:00Z") + i * 86400000).toISOString().slice(0, 10),
        slots:
          from === "2030-06-07" && i === (refresh ? 1 : 0)
            ? [
                {
                  startsAt: refresh ? "2030-06-08T09:00:00.000Z" : "2030-06-07T09:00:00.000Z",
                  endsAt: refresh ? "2030-06-08T10:30:00.000Z" : "2030-06-07T10:30:00.000Z",
                  localStart: "10:00",
                  localEnd: "11:30",
                  durationMinutes: 90,
                  hourlyRateMinor: 80000,
                  slotPriceMinor: 120000,
                  currency: "TND",
                },
              ]
            : [],
      })),
    });
  };
  const { render, fireEvent, waitFor, cleanup, within } = await import("@testing-library/react");
  try {
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchPlaceAvailability } =
      await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchPlaceAvailability, {
          placeId: "p",
          timeZone: "Africa/Tunis",
          resources: [{ resourceId: "f", name: "Field", hasOpeningHours: true, hasPrice: true }],
        }),
      ),
    );
    assert.equal(calls.length, 0);
    fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
    const strip = () => within(view.getByRole("group", { name: "Choose a rental date" }));
    const day = (number: number) =>
      strip().getByRole("button", { name: new RegExp(`June ${number}, 2030`) });
    fireEvent.click(day(8));
    releaseInitialRead();
    await view.findByText("No available times. Try later dates.");
    assert.equal(day(8).getAttribute("aria-pressed"), "true");
    fireEvent.click(day(7));
    await view.findByRole("button", { name: "Select 10:00–11:30" });
    assert.equal(calls.length, 1);
    assert.match(calls[0]!, /availability\?from=2030-06-07&days=7/);
    assert.equal(strip().getAllByRole("button", { pressed: false }).length, 6);
    assert.equal(
      (view.getByRole("button", { name: "Next step" }) as HTMLButtonElement).disabled,
      true,
    );
    fireEvent.click(view.getByRole("button", { name: "Select 10:00–11:30" }));
    assert.match(
      view.getByRole("link", { name: "Next step" }).getAttribute("href")!,
      /bookResource=f/,
    );
    assert.ok(view.getByText(/1 slot selected/));
    assert.ok(view.getAllByText(/120 TND/).length);
    refresh = true;
    fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
    fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
    await view.findByText("No available times. Try later dates.");
    assert.equal(day(7).getAttribute("aria-pressed"), "true");
    assert.equal(view.queryByRole("link", { name: "Next step" }), null);
    fireEvent.click(day(8));
    await view.findByRole("button", { name: "Select 10:00–11:30" });
    fireEvent.click(view.getByRole("button", { name: "Next week" }));
    await waitFor(() => assert.ok(view.getByText("No available times. Try later dates.")));
    assert.equal(view.queryByRole("link", { name: "Next step" }), null);
    assert.equal(view.queryByText("Choose from month calendar"), null);
    for (const [reason, label] of [
      ["MISSING_LOCATION", "Venue country and time zone are not configured."],
      ["MISSING_OPENING_HOURS", "Weekly opening hours are not configured."],
      ["NO_COMPLETE_SLOT", "No full rental session fits the opening hours."],
      ["MISSING_PRICE", "Rental pricing is not configured."],
    ]) {
      unavailableReason = reason!;
      fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
      fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
      await view.findByText(label!);
      assert.equal(view.queryByRole("link", { name: "Next step" }), null);
    }
  } finally {
    cleanup();
    globalThis.fetch = oldFetch;
    for (const [key, value] of before) {
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
