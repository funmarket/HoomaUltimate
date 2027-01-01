import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const place = {
  id: "place-1",
  slug: "p",
  name: "Demo Pitch",
  address: "1 Rue",
  city: "Tunis",
  houma: null,
  countryCode: "TN",
  timezone: "Africa/Tunis",
  latitude: null,
  longitude: null,
  phone: null,
  websiteUrl: null,
  imageUrl: null,
  images: [],
  description: null,
  category: null,
  email: null,
  menuItems: [],
  submissionOrigin: null,
  moderationStatus: "APPROVED",
  archivedAt: null,
  mediaImageLimit: 3,
};
const field = (id: string, name: string) => ({
  id,
  placeId: "place-1",
  name,
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  baseRateMinor: 40_000,
  currency: "TND",
  archivedAt: null,
});
const bookingItem = (startsAt: string, endsAt: string) => ({
  id: "booking-1",
  status: "ACTIVE",
  startsAt,
  endsAt,
  durationMinutes: 60,
  quotedPriceMinor: 12_000,
  quotedCurrency: "TND",
  paymentMethod: "CASH",
  paymentStatus: "UNPAID",
  createdAt: "2030-01-01T00:00:00.000Z",
  resource: {
    id: "field-1",
    name: "North field",
    format: "FIVE_V_FIVE",
    surfaceType: "ARTIFICIAL_TURF",
    environment: "OUTDOOR",
    floodlit: false,
  },
  place: { ...place, timeZone: "Africa/Tunis" },
  viewerRole: "OWNER",
  customer: { username: "sam", displayName: "Sam Player", photoUrl: null },
  allowedActions: ["MARK_PAID"],
});

test("Manage Pitch shares one field list and refreshes only the data each owner change affects", async (t) => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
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
  const { pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-15T10:00:00Z") });
  const today = pitchCalendarToday("Africa/Tunis");
  const startsAt = `${today}T10:00:00.000Z`;
  const endsAt = `${today}T11:00:00.000Z`;
  const calls: string[] = [];
  let fields = [field("field-1", "North field")];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? "GET";
    calls.push(`${method} ${path}`);
    if (path.endsWith("/pitch/place-1/manage"))
      return json({
        place,
        verifiedOwnership: true,
        pendingApplication: null,
        latestRejectedApplication: null,
        approvedPitch: {
          id: "cap",
          summary: "d",
          hourlyRateMinor: 1,
          currency: "TND",
          approvedAt: null,
        },
      });
    if (path.endsWith("/pitch/place-1/resources") && method === "POST") {
      const payload = JSON.parse(String(init?.body));
      assert.equal(payload.slotDurationMinutes, 90);
      fields = [...fields, { ...field("field-2", "South field"), slotDurationMinutes: 90 }];
      return json(fields[1], 201);
    }
    if (path.endsWith("/pitch/place-1/resources")) return json(fields);
    if (path.endsWith("/schedule") && method === "PUT") return json([]);
    if (path.endsWith("/schedule")) return json([]);
    if (path.endsWith("/blocks") && method === "POST") return json({ id: "block-1" }, 201);
    if (path.endsWith("/payment-confirmation")) return json({ kind: "CONFIRMED" });
    if (path.endsWith("/bookings/booking-1")) return json(bookingItem(startsAt, endsAt));
    if (path.endsWith("/bookings/awaiting-count")) return json({ awaitingCount: 0 });
    if (path.endsWith("/bookings"))
      return json({ items: [bookingItem(startsAt, endsAt)], nextCursor: null });
    if (path.includes("/calendar/day"))
      return json({
        resourceId: "field-1",
        resourceName: "North field",
        date: today,
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        setupMissing: [],
        slots: [
          {
            status: "RESERVED",
            awaitingConfirmation: false,
            bookingId: "booking-1",
            startsAt,
            endsAt,
            amountMinor: 12_000,
            currency: "TND",
            paymentStatus: "UNPAID",
          },
        ],
      });
    if (path.includes("/calendar"))
      return json({
        resourceId: "field-1",
        resourceName: "North field",
        month: today.slice(0, 7),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        setupMissing: [],
        days: [],
      });
    return json({ error: { code: "NOT_MOCKED", message: "mock" } }, 404);
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchManagePage } = await import("../packages/frontend/src/pitch/PitchManagePage.tsx");
  const { BrowserRouter } = await import("react-router-dom");
  const count = (suffix: string, method = "GET") =>
    calls.filter((call) => call.startsWith(`${method} `) && call.endsWith(suffix)).length;
  const days = () => calls.filter((call) => call.includes("/calendar/day")).length;
  const snapshot = () => ({
    fields: count("/place-1/resources"),
    bookings: count("/place-1/bookings"),
    days: days(),
    schedules: count("/schedule"),
  });
  const settle = () => new Promise((resolve) => setTimeout(resolve, 60));
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(BrowserRouter, null, React.createElement(PitchManagePage)),
      ),
    );
    const openSection = (name: RegExp) => fireEvent.click(view.getByRole("button", { name }));
    const backToDashboard = async () => {
      fireEvent.click(view.getByRole("link", { name: /Manage Pitch/ }));
      await waitFor(() => assert.ok(view.getByText("Venue information")));
    };
    await waitFor(() => assert.ok(view.getByText("Nothing is waiting for confirmation")));
    await waitFor(() => assert.ok(view.getByText("1 rentable field")));
    await settle();
    assert.equal(
      count("/place-1/resources"),
      1,
      "the dashboard, Setup Checklist, fields and Calendar share one field read",
    );
    assert.equal(count("/place-1/bookings/awaiting-count"), 1, "the dashboard reads one count");
    assert.equal(count("/place-1/bookings"), 0, "the dashboard never loads reservation history");

    // Opening the Calendar adds only the calendar reads.
    openSection(/^Calendar/);
    await waitFor(() => assert.ok(days() >= 1));
    await settle();
    assert.equal(count("/place-1/resources"), 1);
    assert.equal(count("/place-1/bookings"), 0);

    // A phone block changes the calendar only.
    let before = snapshot();
    fireEvent.click(view.getByRole("button", { name: "Add phone reservation or block" }));
    fireEvent.change(view.getByLabelText("Start time"), { target: { value: "14:00" } });
    fireEvent.change(view.getByLabelText("End time"), { target: { value: "15:00" } });
    fireEvent.click(view.getByRole("button", { name: "Record phone reservation" }));
    await waitFor(() => assert.ok(days() > before.days));
    await settle();
    assert.deepEqual(
      { ...snapshot(), days: 0 },
      { ...before, days: 0 },
      "a block never re-reads fields or bookings",
    );

    // Payment confirmation changes bookings and the calendar, never the field list.
    await backToDashboard();
    openSection(/^Reservations/);
    await waitFor(() =>
      assert.ok(view.getAllByRole("button", { name: "Confirm payment received" }).length),
    );
    before = snapshot();
    fireEvent.click(view.getAllByRole("button", { name: "Confirm payment received" })[0]!);
    await waitFor(() => assert.ok(count("/place-1/bookings") > before.bookings));
    await settle();
    assert.equal(count("/place-1/resources"), before.fields);
    await backToDashboard();
    openSection(/^Calendar/);
    await waitFor(() => assert.ok(days() > before.days), { timeout: 2000 });

    // Saving weekly hours refreshes schedules and the calendar, not fields or bookings.
    await backToDashboard();
    openSection(/^Opening hours/);
    before = snapshot();
    fireEvent.click(view.getByRole("button", { name: "Manage hours" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Save opening hours" })));
    fireEvent.click(view.getByRole("button", { name: "Save opening hours" }));
    await waitFor(() =>
      assert.ok(calls.some((call) => call.startsWith("PUT ") && call.endsWith("/schedule"))),
    );
    await settle();
    assert.equal(count("/place-1/resources"), before.fields);
    assert.equal(count("/place-1/bookings"), before.bookings);

    // Creating a field reads the field list exactly once more, never the booking list, and the
    // calendar re-reads when it is next opened.
    await backToDashboard();
    openSection(/^Rentable fields/);
    fireEvent.click(await view.findByRole("button", { name: "Add a rentable field" }));
    before = snapshot();
    fireEvent.change(view.getByLabelText("Field name"), { target: { value: "South field" } });
    fireEvent.click(view.getByRole("button", { name: "Add 30 minutes" }));
    assert.ok(view.getByText("90 min"));
    fireEvent.click(view.getByRole("button", { name: "Add field" }));
    await waitFor(() => assert.ok(view.getAllByText("South field").length >= 1));
    await settle();
    assert.equal(count("/place-1/resources"), before.fields + 1);
    assert.equal(count("/place-1/bookings"), before.bookings);
    await backToDashboard();
    await waitFor(() => assert.ok(view.getByText("2 rentable fields")));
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
