import assert from "node:assert/strict";
import test from "node:test";

test("public Pitch detail shows server availability and resource rates for its exact venue and resolves Today at click time", async (t) => {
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
  const { pitchCalendarMonth, pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-30T22:59:00Z") });
  const date = pitchCalendarToday("Africa/Tunis");
  const month = pitchCalendarMonth(date);
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(`${url.pathname}${url.search}`);
    if (url.pathname.endsWith("/calendar/month")) {
      return Response.json({
        resourceId: "field-1",
        resourceName: "North field",
        month,
        timeZone: "Africa/Tunis",
        days: [{ date, status: "AVAILABLE", availableCount: 1 }],
      });
    }
    if (url.pathname.endsWith("/calendar/day")) {
      const date = url.searchParams.get("date")!;
      return Response.json({
        resourceId: "field-1",
        resourceName: "North field",
        date,
        timeZone: "Africa/Tunis",
        slots: [
          {
            status: "AVAILABLE",
            startsAt: `${date}T17:00:00.000Z`,
            endsAt: `${date}T18:00:00.000Z`,
            localStart: "18:00",
            localEnd: "19:00",
            durationMinutes: 60,
            hourlyRateMinor: 12_000,
            slotPriceMinor: 12_000,
            currency: "TND",
          },
        ],
      });
    }
    return Response.json({ items: [availableSlot(date)], nextCursor: null });
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor, within } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchPlaceAvailability } =
      await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchPlaceAvailability, {
          placeId: "place-1",
          timeZone: "Africa/Tunis",
          resources: [
            {
              resourceId: "field-unpriced",
              name: "Field not yet priced",
              hasOpeningHours: true,
              hasPrice: false,
            },
            { resourceId: "field-1", name: "North field", hasOpeningHours: true, hasPrice: true },
          ],
        }),
      ),
    );

    await waitFor(() => assert.ok(view.getByLabelText("North field schedule")));
    assert.equal(
      (view.getByRole("combobox", { name: "Select field" }) as HTMLSelectElement).value,
      "field-1",
    );
    assert.ok(view.getByText("Hourly rate: 12 TND / hour"));
    assert.ok(view.getByText("Slot total: 12 TND"));
    assert.ok(view.getByText("Times shown in venue time · Africa/Tunis"));
    assert.ok(view.getByText("18:00–19:00"));
    fireEvent.click(view.getByRole("button", { name: "Select 18:00–19:00" }));
    assert.ok(view.getByRole("link", { name: "Continue to reserve" }));
    assert.ok(
      requests.some((path) => path.includes("/pitch/place-1/resources/field-1/calendar/day?date=")),
    );
    assert.ok(requests.some((path) => path.includes(`date=${date}`)));
    assert.ok(requests.some((path) => path.includes("/calendar/day?date=")));
    assert.ok(requests.some((path) => path.includes(`/calendar/month?month=${month}`)));
    view.container.querySelector("details.pitch-rental-month")!.setAttribute("open", "");
    assert.equal(view.getAllByRole("button", { name: "Today" }).length, 1);
    fireEvent.click(view.getByRole("button", { name: "Next month" }));
    await waitFor(() =>
      assert.ok(requests.some((path) => path.includes("/calendar/month?month="))),
    );
    assert.equal(view.queryByRole("link", { name: "Continue to reserve" }), null);
    fireEvent.click(view.getByRole("button", { name: "Previous month" }));
    await waitFor(() =>
      assert.ok(requests.some((path) => path.endsWith("/calendar/day?date=2030-06-01"))),
    );
    await view.findByRole("button", { name: "Select 18:00–19:00" });
    t.mock.timers.setTime(new Date("2030-06-30T23:01:00Z").getTime());
    const priorJulyReads = requests.filter((path) =>
      path.endsWith("/calendar/day?date=2030-07-01"),
    ).length;
    fireEvent.click(view.getByRole("button", { name: "Today" }));
    await waitFor(() =>
      assert.equal(
        requests.filter((path) => path.endsWith("/calendar/day?date=2030-07-01")).length,
        priorJulyReads + 1,
      ),
    );
    const week = within(view.getByRole("group", { name: "Choose a rental date" }));
    const selectedDay = week.getByRole("button", { pressed: true });
    assert.match(selectedDay.getAttribute("aria-label") ?? "", /July 1, 2030/);
    assert.equal(selectedDay.getAttribute("aria-current"), "date");
    fireEvent.change(view.getByRole("combobox", { name: "Select field" }), {
      target: { value: "field-unpriced" },
    });
    assert.ok(view.getByText("Booking not set up yet. Field pricing has not been set."));
    assert.equal(view.queryByText("No rentable fields are currently available."), null);
    assert.equal(view.queryByRole("link", { name: "Continue to reserve" }), null);
    assert.equal(
      requests.some((path) => path.includes("field-unpriced")),
      false,
    );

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

test("switching fields hides the previous month's availability until the selected field loads", () =>
  checkFieldChange(false));

test("a late month failure preserves the selected day's schedule and Reserve link", () =>
  checkFieldChange(true));

async function checkFieldChange(monthFails: boolean) {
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
  const monthRequests: string[] = [];
  const dayRequests: URL[] = [];
  let resolveSecondMonth!: (response: Response) => void;
  const secondMonthResponse = new Promise<Response>((resolve) => (resolveSecondMonth = resolve));
  let cleanupRendered: (() => void) | undefined;
  let secondMonthResolved = false;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const { pitchCalendarDateLabel, pitchCalendarMonth, pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  const date = pitchCalendarToday("Africa/Tunis");
  const month = pitchCalendarMonth(date);
  const nextDate = `${month}-${date.endsWith("-01") ? "02" : "01"}`;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/calendar/month")) {
      monthRequests.push(url.pathname);
      if (url.pathname.includes("/field-2/")) {
        return secondMonthResponse;
      }
      return Response.json({
        resourceId: "field-1",
        resourceName: "North field",
        month,
        timeZone: "Africa/Tunis",
        days: [{ date, status: "AVAILABLE", availableCount: 1 }],
      });
    }
    if (url.pathname.endsWith("/calendar/day")) {
      dayRequests.push(url);
      const date = url.searchParams.get("date")!;
      const resourceId = url.pathname.includes("/field-2/") ? "field-2" : "field-1";
      return Response.json({
        resourceId,
        resourceName: resourceId === "field-2" ? "Indoor field" : "North field",
        date,
        timeZone: "Africa/Tunis",
        slots: [
          {
            status: "AVAILABLE",
            startsAt: `${date}T17:00:00.000Z`,
            endsAt: `${date}T18:00:00.000Z`,
            localStart: "18:00",
            localEnd: "19:00",
            durationMinutes: 60,
            hourlyRateMinor: 12_000,
            slotPriceMinor: 12_000,
            currency: "TND",
          },
        ],
      });
    }
    return Response.json({ items: [], nextCursor: null });
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    cleanupRendered = cleanup;
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchPlaceAvailability } =
      await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchPlaceAvailability, {
          placeId: "place-1",
          timeZone: "Africa/Tunis",
          resources: [
            { resourceId: "field-1", name: "North field", hasOpeningHours: true, hasPrice: true },
            { resourceId: "field-2", name: "Indoor field", hasOpeningHours: true, hasPrice: true },
          ],
        }),
      ),
    );

    view.container.querySelector("details.pitch-rental-month")!.setAttribute("open", "");
    const oldFieldAvailability = /available, 1 available/;
    await waitFor(() => assert.ok(view.getByRole("button", { name: oldFieldAvailability })));
    fireEvent.change(view.getByRole("combobox", { name: "Select field" }), {
      target: { value: "field-2" },
    });
    await waitFor(() => assert.ok(monthRequests.some((path) => path.includes("/field-2/"))));
    const staleAvailabilityVisible =
      view.queryByRole("button", {
        name: oldFieldAvailability,
      }) !== null;

    await view.findByLabelText("Indoor field schedule");
    if (monthFails) {
      const pendingDate = view.getByRole("button", {
        name: `${pitchCalendarDateLabel(nextDate)}, loading details`,
      }) as HTMLButtonElement;
      assert.equal(pendingDate.disabled, false);
      assert.equal(pendingDate.querySelector(".pitch-owner-calendar__marker"), null);
      fireEvent.click(pendingDate);
      await waitFor(() =>
        assert.ok(
          dayRequests.some(
            (url) =>
              url.pathname.includes("/field-2/") && url.searchParams.get("date") === nextDate,
          ),
        ),
      );
      fireEvent.click(await view.findByRole("button", { name: "Select 18:00–19:00" }));
      await waitFor(() =>
        assert.match(
          view.getByRole("link", { name: "Continue to reserve" }).getAttribute("href") ?? "",
          new RegExp(nextDate),
        ),
      );
    }
    resolveSecondMonth(
      monthFails
        ? Response.json({ message: "Month unavailable" }, { status: 503 })
        : Response.json({
            resourceId: "field-2",
            resourceName: "Indoor field",
            month,
            timeZone: "Africa/Tunis",
            days: [{ date, status: "CLOSED", availableCount: 0 }],
          }),
    );
    secondMonthResolved = true;
    if (monthFails) {
      await waitFor(() => assert.ok(view.container.querySelector(".error")));
      assert.ok(view.getByLabelText("Indoor field schedule"));
      const selected = view.getByRole("button", {
        name: `${pitchCalendarDateLabel(nextDate)}, availability unknown`,
        pressed: true,
      });
      assert.equal(selected.querySelector(".pitch-owner-calendar__marker"), null);
      assert.match(
        view.getByRole("link", { name: "Continue to reserve" }).getAttribute("href") ?? "",
        /bookResource=field-2/,
      );
    } else {
      await waitFor(() => assert.ok(view.getByRole("button", { name: /closed, 0 available/ })));
    }
    assert.equal(staleAvailabilityVisible, false);
  } finally {
    if (!secondMonthResolved) {
      resolveSecondMonth(
        Response.json({
          resourceId: "field-2",
          resourceName: "Indoor field",
          month,
          timeZone: "Africa/Tunis",
          days: [{ date, status: "CLOSED", availableCount: 0 }],
        }),
      );
    }
    cleanupRendered?.();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
}

function availableSlot(date: string) {
  return {
    resourceId: "field-1",
    resourceName: "North field",
    format: "FIVE_V_FIVE",
    surfaceType: "ARTIFICIAL_TURF",
    environment: "OUTDOOR",
    floodlit: true,
    slotDurationMinutes: 60,
    startsAt: `${date}T18:00:00.000Z`,
    endsAt: `${date}T19:00:00.000Z`,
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
