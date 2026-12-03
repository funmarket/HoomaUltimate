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
  const { pitchCalendarMonth, pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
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
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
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
          resources: [{ resourceId: "field-1", name: "North field" }],
        }),
      ),
    );

    await waitFor(() => assert.ok(view.getByLabelText("North field schedule")));
    assert.ok(view.getByText("Hourly rate: 12 TND / hour"));
    assert.ok(view.getByText("Slot total: 12 TND"));
    assert.ok(view.getByText("Times shown in venue time · Africa/Tunis"));
    assert.ok(view.getByText("18:00–19:00"));
    assert.ok(view.getByRole("link", { name: "Reserve this time" }));
    assert.ok(
      requests.some((path) => path.includes("/pitch/place-1/resources/field-1/calendar/day?date=")),
    );
    assert.ok(requests.some((path) => path.includes(`date=${date}`)));
    assert.ok(requests.some((path) => path.includes("/calendar/day?date=")));
    assert.ok(requests.some((path) => path.includes(`/calendar/month?month=${month}`)));
    fireEvent.click(view.getByRole("button", { name: "Next month" }));
    await waitFor(() =>
      assert.ok(requests.some((path) => path.includes("/calendar/month?month="))),
    );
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
  const { pitchCalendarMonth, pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  const date = pitchCalendarToday("Africa/Tunis");
  const month = pitchCalendarMonth(date);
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
            { resourceId: "field-1", name: "North field" },
            { resourceId: "field-2", name: "Indoor field" },
          ],
        }),
      ),
    );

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
      assert.match(
        view.getByRole("link", { name: "Reserve this time" }).getAttribute("href") ?? "",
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
