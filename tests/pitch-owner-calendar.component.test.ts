import { pitchOperationsHost } from "./helpers/pitch-operations-host.ts";
import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  pitchCalendarToday,
  pitchVenueLocalDateTimeToIso,
} from "../packages/frontend/src/pitch/pitch-calendar-time.js";

test("Pitch owner calendar loads field data, navigates months and expands one authorized booking card and resolves Today at click time", async (t) => {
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
  const todayMonth = today.slice(0, 7);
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
    if (url.pathname.endsWith("/resources")) {
      body = [
        { id: "field-1", name: "North field", archivedAt: null },
        { id: "field-2", name: "Indoor field", archivedAt: null },
      ];
    } else if (url.pathname.endsWith("/calendar/month")) {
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
            awaitingConfirmation: false,
            bookingId: "booking-1",
            startsAt: slotStart,
            endsAt: slotEnd,
            amountMinor: 12_000,
            currency: "TND",
            paymentStatus: "UNPAID",
          },
          {
            status: "RESERVED",
            awaitingConfirmation: false,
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
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        await pitchOperationsHost(React, PitchOwnerCalendar, {
          placeId: "place-1",
          venueTimeZone: "Africa/Tunis",
        }),
      ),
    );
    fireEvent.click(await view.findByRole("button", { name: "Month view" }));
    await waitFor(() =>
      assert.ok(view.getByRole("button", { name: /3 available, 1 reserved unpaid/ })),
    );
    assert.ok(view.getAllByText("Available").length >= 2);
    assert.equal(view.getByLabelText("Available slots this month").textContent, "3");
    assert.equal(view.getByLabelText("Reserved slots this month").textContent, "2");
    assert.equal(view.getByLabelText("Blocked slots this month").textContent, "1");
    assert.equal(view.getByLabelText("Completed slots this month").textContent, "0");
    assert.ok(view.getByText(/35 TND \/ hour/));
    assert.ok(view.getByText(/Slot total: 35 TND/));
    assert.ok(view.getAllByText("Confirmed · unpaid").length >= 1);
    assert.ok(view.getByText(/Blocked · maintenance/i));
    const reservationRows = view.getAllByRole("button", { name: /Show reservation details/ });
    assert.match(reservationRows[0]!.className, /pitch-owner-calendar__slot--reserved-unpaid/);
    assert.match(reservationRows[1]!.className, /pitch-owner-calendar__slot--reserved-paid/);
    fireEvent.click(reservationRows[0]!);
    await waitFor(() => assert.ok(view.getByText("Sam Player")));
    assert.ok(view.getAllByText("Confirmed · unpaid").length >= 2);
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
        .getByRole("button", { name: /Confirmed · unpaid.*Hide reservation details/ })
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
    fireEvent.click(view.getByRole("button", { name: "Next month" }));
    await waitFor(() =>
      assert.ok(
        requests.some((path) =>
          path.includes(`month=${encodeURIComponent(shiftMonth(todayMonth))}`),
        ),
      ),
    );
    fireEvent.change(view.getByLabelText("Calendar field"), { target: { value: "field-2" } });
    await waitFor(() =>
      assert.ok(requests.some((path) => path.includes("resources/field-2/calendar/month"))),
    );
    t.mock.timers.setTime(new Date("2030-06-15T23:01:00Z").getTime());
    fireEvent.click(view.getByRole("button", { name: "Today" }));
    await waitFor(() =>
      assert.ok(requests.some((path) => path.endsWith("/calendar/day?date=2030-06-16"))),
    );
    const selected = view.container.querySelector(
      '.pitch-owner-calendar__day[aria-pressed="true"]',
    )!;
    assert.equal(selected.querySelector("span")?.textContent, "16");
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

function shiftMonth(month: string) {
  const [year, monthNumber] = month.split("-").map(Number);
  const shifted = new Date(Date.UTC(year!, monthNumber!, 1));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}`;
}

type OfflineGateScenario = {
  readonly venueTimeZone: string | null;
  readonly unavailableReason:
    "SETUP_INCOMPLETE" | "PITCH_NOT_APPROVED" | "RESOURCE_ARCHIVED" | null;
  readonly archivedAt: string | null;
  /** Visible once the month read has resolved, so gating is asserted on loaded data. */
  readonly loadedNotice: RegExp;
  readonly setupMissing?: readonly string[];
};

async function mountOfflineGateCalendar(t: TestContext, scenario: OfflineGateScenario) {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    let body: unknown = [];
    if (url.pathname.endsWith("/resources")) {
      body = [{ id: "field-1", name: "North field", archivedAt: scenario.archivedAt }];
    } else if (url.pathname.endsWith("/calendar/month")) {
      body = {
        resourceId: "field-1",
        resourceName: "North field",
        month: url.searchParams.get("month"),
        timeZone: scenario.venueTimeZone,
        bookable: scenario.unavailableReason === null,
        unavailableReason: scenario.unavailableReason,
        setupMissing: scenario.setupMissing ?? [],
        days: [],
      };
    } else if (url.pathname.endsWith("/calendar/day")) {
      body = {
        resourceId: "field-1",
        resourceName: "North field",
        date: url.searchParams.get("date"),
        timeZone: scenario.venueTimeZone,
        bookable: scenario.unavailableReason === null,
        unavailableReason: scenario.unavailableReason,
        setupMissing: scenario.setupMissing ?? [],
        slots: [],
      };
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchOwnerCalendar } =
    await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      await pitchOperationsHost(React, PitchOwnerCalendar, {
        placeId: "place-1",
        venueTimeZone: scenario.venueTimeZone,
      }),
    ),
  );
  t.after(() => {
    cleanup();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  });
  await waitFor(() => assert.ok(view.getByText(scenario.loadedNotice)));
  return { view, waitFor };
}

function offlineButton(view: {
  getByRole: (role: string, options: { name: string }) => HTMLElement;
}) {
  return view.getByRole("button", { name: "Add phone reservation or block" }) as HTMLButtonElement;
}

test("Pitch owner can record a phone reservation when only online pricing setup is incomplete", async (t) => {
  const { view } = await mountOfflineGateCalendar(t, {
    venueTimeZone: "Africa/Tunis",
    unavailableReason: "SETUP_INCOMPLETE",
    archivedAt: null,
    loadedNotice: /Booking setup is incomplete/,
  });
  assert.equal(
    offlineButton(view).disabled,
    false,
    "offline blocks do not depend on a base rate or currency",
  );
});

test("Pitch owner phone reservations stay disabled, with a reason, until the venue location details are set", async (t) => {
  const { view } = await mountOfflineGateCalendar(t, {
    venueTimeZone: null,
    unavailableReason: "SETUP_INCOMPLETE",
    archivedAt: null,
    loadedNotice: /Booking setup is incomplete/,
  });
  assert.equal(offlineButton(view).disabled, true);
  assert.ok(
    view.getByText(
      /Phone reservations and blocks become available once the venue location details are set up/i,
    ),
  );
  assert.equal(view.queryByText(/shown in UTC/i), null, "never fall back to UTC silently");
  assert.equal(view.queryByLabelText("Start time"), null);
});

test("Pitch owner phone reservations stay disabled for unapproved Pitches and archived fields", async (t) => {
  for (const scenario of [
    {
      unavailableReason: "PITCH_NOT_APPROVED",
      archivedAt: null,
      loadedNotice: /not currently approved/,
    },
    {
      unavailableReason: "RESOURCE_ARCHIVED",
      archivedAt: "2030-01-01T00:00:00.000Z",
      loadedNotice: /archived and cannot accept new bookings/,
    },
  ] as const) {
    await t.test(scenario.unavailableReason, async (subtest) => {
      const { view } = await mountOfflineGateCalendar(subtest, {
        venueTimeZone: "Africa/Tunis",
        ...scenario,
      });
      assert.equal(offlineButton(view).disabled, true);
    });
  }
});

test("Pitch owner calendar names the specific missing online-booking setup, ignoring opening hours", async (t) => {
  const { view } = await mountOfflineGateCalendar(t, {
    venueTimeZone: "Africa/Tunis",
    unavailableReason: "SETUP_INCOMPLETE",
    archivedAt: null,
    setupMissing: ["BASE_RATE", "CURRENCY", "SCHEDULE"],
    loadedNotice: /Booking setup is incomplete/,
  });
  const notice = view.getByText(/Booking setup is incomplete/);
  assert.match(notice.textContent ?? "", /field rate, field currency/);
  assert.doesNotMatch(notice.textContent ?? "", /opening hours|schedule/i);
  assert.equal(offlineButton(view).disabled, false);
});
