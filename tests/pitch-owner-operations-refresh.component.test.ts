import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

const place = {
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
};
const booking = (startsAt: string, endsAt: string) => ({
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
    floodlit: true,
  },
  place,
  viewerRole: "OWNER",
  customer: { username: "sam", displayName: "Sam Player", photoUrl: null },
  allowedActions: ["MARK_PAID"],
});

test("owner bookings, calendar and field list refresh through one shared operations epoch", async (t) => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const originalFetch = globalThis.fetch;
  const { pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-15T10:00:00Z") });
  const today = pitchCalendarToday("Africa/Tunis");
  const startsAt = `${today}T10:00:00.000Z`;
  const endsAt = `${today}T11:00:00.000Z`;
  const requests: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(`${url.pathname}${url.search}`);
    let body: unknown;
    if (url.pathname.endsWith("/resources")) {
      body = [{ id: "field-1", name: "North field", archivedAt: null }];
    } else if (url.pathname.endsWith("/calendar/month")) {
      body = {
        resourceId: "field-1",
        resourceName: "North field",
        month: url.searchParams.get("month"),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        days: [],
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
            startsAt,
            endsAt,
            amountMinor: 12_000,
            currency: "TND",
            paymentStatus: "UNPAID",
          },
        ],
      };
    } else if (url.pathname.endsWith("/payment-confirmation")) {
      body = { kind: "CONFIRMED" };
    } else if (url.pathname.endsWith("/bookings")) {
      body = { items: [booking(startsAt, endsAt)], nextCursor: null };
    } else {
      body = booking(startsAt, endsAt);
    }
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchOwnerCalendar } =
    await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
  const { PitchBookingManagement } =
    await import("../packages/frontend/src/pitch/PitchBookingManagement.tsx");
  const count = (suffix: string) => requests.filter((path) => path.includes(suffix)).length;
  function Host() {
    const [epoch, setEpoch] = React.useState(0);
    const bump = React.useCallback(() => setEpoch((value) => value + 1), []);
    return React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(PitchBookingManagement, {
        placeId: "place-1",
        refreshEpoch: epoch,
        onOperationsChanged: bump,
      }),
      React.createElement(PitchOwnerCalendar, {
        placeId: "place-1",
        venueTimeZone: "Africa/Tunis",
        refreshEpoch: epoch,
        onOperationsChanged: bump,
      }),
    );
  }
  const view = render(React.createElement(Host));
  try {
    await waitFor(() => assert.equal(count("/place-1/bookings"), 1));
    await waitFor(() => assert.ok(count("/calendar/day") >= 1));
    const before = {
      list: count("/place-1/bookings"),
      day: count("/calendar/day"),
      fields: count("/resources"),
    };

    // Confirming payment from the booking list refreshes the calendar and field list too.
    fireEvent.click(view.getAllByRole("button", { name: "Confirm payment received" })[0]!);
    await waitFor(() => assert.ok(count("/calendar/day") > before.day));
    assert.ok(count("/place-1/bookings") > before.list);
    assert.ok(count("/resources") > before.fields);
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
