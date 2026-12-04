import assert from "node:assert/strict";
import test from "node:test";
import { calendarFields } from "./helpers/pitch-owner-calendar-fixture.js";
import {
  pitchCalendarToday,
  pitchVenueLocalDateTimeToIso,
  shiftPitchCalendarDate,
} from "../packages/frontend/src/pitch/pitch-calendar-time.js";

test("Pitch owner calendar navigates dates across months, retains status counts, expands authorized bookings and resolves Today at click time", async (t) => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  const blockBodies: Record<string, unknown>[] = [];
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-15T22:59:00Z") });
  const today = pitchCalendarToday("Africa/Tunis");
  const nextDate = shiftPitchCalendarDate(today, 7);
  const slotStart = `${today}T10:00:00.000Z`;
  const slotEnd = `${today}T11:00:00.000Z`;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push(`${url.pathname}${url.search}`);
    let body: unknown;
    if (url.pathname.endsWith("/calendar/month")) {
      const month = url.searchParams.get("month")!;
      body = {
        resourceId: url.pathname.includes("field-2") ? "field-2" : "field-1",
        resourceName: "North field",
        month,
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        days: [
          {
            date: today,
            availableCount: 3,
            reservedCount: 2,
            reservedUnpaidCount: 1,
            reservedPaidCount: 1,
            confirmedFreeCount: 0,
            completedCount: 0,
            blockedCount: 1,
            closed: false,
          },
          ...(month === "2030-07"
            ? [
                {
                  date: "2030-07-02",
                  availableCount: 5,
                  reservedCount: 3,
                  reservedUnpaidCount: 2,
                  reservedPaidCount: 1,
                  confirmedFreeCount: 0,
                  completedCount: 0,
                  blockedCount: 0,
                  closed: false,
                },
              ]
            : []),
        ],
      };
    } else if (url.pathname.endsWith("/calendar/day")) {
      body = {
        resourceId: "field-1",
        resourceName: "North field",
        date: url.searchParams.get("date"),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        slots: [
          {
            status: "RESERVED",
            bookingId: "booking-1",
            startsAt: slotStart,
            endsAt: slotEnd,
            amountMinor: 12_000,
            currency: "TND",
            paymentStatus: "UNPAID",
          },
          {
            status: "RESERVED",
            bookingId: "booking-2",
            startsAt: `${today}T13:00:00.000Z`,
            endsAt: `${today}T14:00:00.000Z`,
            amountMinor: 12_000,
            currency: "TND",
            paymentStatus: "PAID",
          },
          {
            status: "AVAILABLE",
            startsAt: slotEnd,
            endsAt: `${today}T12:00:00.000Z`,
            hourlyRateMinor: 35_000,
            slotPriceMinor: 35_000,
            currency: "TND",
          },
          {
            status: "BLOCKED",
            blockId: "block-1",
            startsAt: `${today}T12:00:00.000Z`,
            endsAt: `${today}T13:00:00.000Z`,
            reason: "MAINTENANCE",
          },
        ],
      };
    } else if (url.pathname.endsWith("/blocks") && init?.method === "POST") {
      blockBodies.push(JSON.parse(String(init.body)) as Record<string, unknown>);
      body = [];
    } else if (url.pathname.endsWith("/blocks/block-1") && init?.method === "DELETE") {
      body = [];
    } else if (url.pathname.endsWith("/payment-confirmation")) {
      body = { kind: "CONFIRMED" };
    } else {
      body = {
        id: "booking-1",
        status: "ACTIVE",
        startsAt: slotStart,
        endsAt: slotEnd,
        durationMinutes: 60,
        quotedPriceMinor: 12_000,
        quotedCurrency: "TND",
        paymentMethod: "CASH",
        paymentStatus: "UNPAID",
        createdAt: new Date().toISOString(),
        resource: {
          id: "field-1",
          name: "North field",
          format: "FIVE_V_FIVE",
          surfaceType: "ARTIFICIAL_TURF",
          environment: "OUTDOOR",
          floodlit: true,
        },
        place: {
          id: "place-1",
          slug: "north",
          name: "North Pitch",
          address: "1 Road",
          city: "Tunis",
          houma: null,
          countryCode: "TN",
          timeZone: "Africa/Tunis",
          latitude: null,
          longitude: null,
          phone: null,
          websiteUrl: null,
          email: null,
        },
        viewerRole: "OWNER",
        customer: { username: "sam_player", displayName: "Sam Player", photoUrl: null },
        allowedActions: ["MARK_PAID"],
      };
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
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
    const { PitchOwnerCalendar } =
      await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
    const transport = { baseUrl: "http://localhost" };
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(PitchOwnerCalendar, {
          placeId: "place-1",
          venueTimeZone: "Africa/Tunis",
          managedResources: { status: "ready", items: calendarFields },
        }),
      ),
    );
    await waitFor(() =>
      assert.ok(view.getByRole("button", { name: /3 available, 1 reserved unpaid/ })),
    );
    const dateMarkers = view.container.querySelector(
      ".pitch-owner-calendar__date-card[aria-pressed='true'] .pitch-owner-calendar__date-markers",
    );
    assert.ok(dateMarkers?.querySelector(".is-available"));
    assert.ok(dateMarkers?.querySelector(".is-unpaid"));
    assert.ok(dateMarkers?.querySelector(".is-paid"));
    assert.ok(view.getByText(/35 TND \/ hour/));
    assert.ok(view.getByText(/Slot total: 35 TND/));
    assert.ok(view.getAllByText("Reserved · unpaid").length >= 1);
    assert.ok(view.getByText(/Blocked · maintenance/i));
    const reservationRows = view.getAllByRole("button", { name: /Show reservation details/ });
    assert.match(reservationRows[0]!.className, /pitch-owner-calendar__slot--reserved-unpaid/);
    assert.match(reservationRows[1]!.className, /pitch-owner-calendar__slot--reserved-paid/);
    fireEvent.click(reservationRows[0]!);
    await waitFor(() => assert.ok(view.getByText("Sam Player")));
    assert.ok(view.getAllByText("Reserved · unpaid").length >= 2);
    assert.ok(view.getByText("@sam_player"));
    fireEvent.click(view.getByRole("button", { name: "Confirm payment received" }));
    await waitFor(() => assert.ok(requests.some((path) => path.endsWith("/payment-confirmation"))));
    await waitFor(() =>
      assert.ok(
        requests.filter((path) => path.endsWith(`/calendar/day?date=${today}`)).length >= 2,
      ),
    );
    assert.equal(
      view
        .getByRole("button", { name: /Reserved · unpaid.*Hide reservation details/ })
        .getAttribute("aria-expanded"),
      "true",
      "refreshing the calendar after receipt confirmation keeps the selected booking expanded",
    );
    fireEvent.click(view.getByRole("button", { name: "Block time" }));
    assert.ok(view.getByText(/does not create a customer, booking, or payment record/i));
    fireEvent.change(view.getByLabelText("Field to block"), { target: { value: "field-2" } });
    fireEvent.change(view.getByLabelText("Block date"), { target: { value: today } });
    fireEvent.change(view.getByLabelText("Start time"), { target: { value: "14:00" } });
    fireEvent.change(view.getByLabelText("End time"), { target: { value: "15:30" } });
    fireEvent.change(view.getByLabelText("Internal note"), {
      target: { value: "Confirmed by phone with venue" },
    });
    fireEvent.click(view.getByRole("button", { name: "Record phone reservation" }));
    await waitFor(() => assert.equal(blockBodies.length, 1));
    const blockStart = pitchVenueLocalDateTimeToIso(`${today}T14:00`, "Africa/Tunis");
    const blockEnd = pitchVenueLocalDateTimeToIso(`${today}T15:30`, "Africa/Tunis");
    assert.equal(blockStart.kind, "OK");
    assert.equal(blockEnd.kind, "OK");
    assert.deepEqual(blockBodies[0], {
      startsAt: blockStart.kind === "OK" ? blockStart.iso : null,
      endsAt: blockEnd.kind === "OK" ? blockEnd.iso : null,
      reason: "PHONE_RESERVATION",
      note: "Confirmed by phone with venue",
    });
    await waitFor(() =>
      assert.ok(
        requests.includes(
          `/api/v1/pitch/places/place-1/resources/field-2/calendar/day?date=${today}`,
        ),
      ),
    );
    fireEvent.click(view.getByRole("button", { name: "Add phone reservation or block" }));
    fireEvent.change(view.getByLabelText("Start time"), { target: { value: "16:00" } });
    fireEvent.change(view.getByLabelText("End time"), { target: { value: "15:00" } });
    fireEvent.click(view.getByRole("button", { name: "Record phone reservation" }));
    assert.match(view.getByRole("alert").textContent ?? "", /End time must be after start time/);
    assert.equal(blockBodies.length, 1, "invalid ranges never reach the block API");
    assert.equal(
      requests.some((path) => path.endsWith("/bookings")),
      false,
      "phone reservations use the audited block API instead of fabricating a customer booking",
    );
    fireEvent.click(view.getByRole("button", { name: "Remove block" }));
    await waitFor(() => assert.ok(requests.some((path) => path.endsWith("/blocks/block-1"))));
    fireEvent.click(view.getByRole("button", { name: "Next seven days" }));
    await waitFor(() =>
      assert.ok(requests.some((path) => path.endsWith(`/calendar/day?date=${nextDate}`))),
    );
    fireEvent.change(view.getByLabelText("Calendar field"), { target: { value: "field-2" } });
    await waitFor(() =>
      assert.ok(requests.some((path) => path.includes("resources/field-2/calendar/day"))),
    );
    const selectedBeforeRefresh = view
      .getByRole("button", { pressed: true })
      .getAttribute("aria-label");
    const calendarReads = requests.filter((path) => path.includes("/field-2/calendar/day?")).length;
    view.rerender(
      React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(PitchOwnerCalendar, {
          placeId: "place-1",
          venueTimeZone: "Africa/Tunis",
          managedResources: { status: "ready", items: calendarFields },
          setupRevision: 1,
        }),
      ),
    );
    await waitFor(() => {
      assert.equal(
        requests.filter((path) => path.endsWith("/resources")).length,
        0,
        "the calendar consumes the existing managed resource result without a private refetch",
      );
      assert.equal(
        requests.filter((path) => path.includes("/field-2/calendar/day?")).length,
        calendarReads + 1,
      );
    });
    assert.equal((view.getByLabelText("Calendar field") as HTMLSelectElement).value, "field-2");
    await waitFor(() =>
      assert.equal(
        view.getByRole("button", { pressed: true }).getAttribute("aria-label"),
        selectedBeforeRefresh,
      ),
    );
    fireEvent.click(view.getByRole("button", { name: "Next seven days" }));
    await waitFor(() =>
      assert.ok(
        requests.some((path) => path.includes("resources/field-2/calendar/month?month=2030-07")),
      ),
    );
    await waitFor(() =>
      assert.ok(
        view.getByRole("button", {
          name: /5 available, 2 reserved unpaid, 1 reserved paid/,
        }),
      ),
    );
    t.mock.timers.setTime(new Date("2030-06-15T23:01:00Z").getTime());
    fireEvent.click(view.getByRole("button", { name: "Today" }));
    await waitFor(() =>
      assert.ok(requests.some((path) => path.endsWith("/calendar/day?date=2030-06-16"))),
    );
    const selected = view.getByRole("button", { pressed: true });
    assert.equal(selected.querySelector(".pitch-owner-calendar__date-number")?.textContent, "16");
    assert.ok(selected.classList.contains("is-today"));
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
