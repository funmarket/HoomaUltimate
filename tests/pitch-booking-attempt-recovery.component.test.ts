import assert from "node:assert/strict";
import test from "node:test";

test("a booking retry after auth return and availability reload reuses its account key", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch?date=2030-06-12",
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
  const bookingRequests: Record<string, unknown>[] = [];
  let reservationCommitted = false;
  for (const key of globals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session"))
      return Response.json({
        id: "account-a",
        presentation: { username: "member", displayName: "Member", photoUrl: null, bio: null },
        transports: ["web"],
        platformRoles: [],
        managerCapabilities: [],
        communities: [],
      });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: reservationCommitted ? [] : [slot], nextCursor: null });
    if (url.pathname.endsWith("/resources/field-1/quote"))
      return Response.json({
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        durationMinutes: 60,
        amountMinor: 5000,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      });
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingRequests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      if (bookingRequests.length === 1) {
        reservationCommitted = true;
        return Promise.reject(new TypeError("connection lost after server commit"));
      }
      return Response.json({ id: "booking-1" });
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
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { BrowserRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchPage } = await import("../packages/frontend/src/pitch/PitchPage.tsx");
    const renderPitch = () =>
      render(
        React.createElement(
          BrowserRouter,
          null,
          React.createElement(
            HoomaFrontendProvider,
            { transport: { baseUrl: "http://localhost" } },
            React.createElement(PitchPage),
          ),
        ),
      );

    let view = renderPitch();
    fireEvent.click(await view.findByRole("button", { name: "Reserve this time" }));
    fireEvent.change(await view.findByLabelText("Payment arrangement"), {
      target: { value: "CASH" },
    });
    fireEvent.click(await view.findByRole("button", { name: "Reserve with Cash" }));
    await waitFor(() => assert.ok(view.getByRole("alert")));
    assert.equal(bookingRequests.length, 1);
    const committedAttemptKey = bookingRequests[0]?.idempotencyKey;
    assert.equal(new URL(dom.window.location.href).searchParams.get("bookResource"), "field-1");
    fireEvent.change(view.getByLabelText("Payment arrangement"), {
      target: { value: "PAY_BY_PHONE" },
    });
    fireEvent.click(view.getByRole("button", { name: "Reserve with payment by phone" }));
    assert.ok(await view.findByText(/check your original reservation before confirming/i));
    assert.equal(bookingRequests.length, 1);

    cleanup();
    view = renderPitch();
    assert.equal(await view.findByText("No available fields found").then(() => true), true);
    fireEvent.click(await view.findByRole("button", { name: "Retry reservation" }));
    await waitFor(() => assert.equal(bookingRequests.length, 2));
    assert.equal(bookingRequests[1]?.idempotencyKey, committedAttemptKey);
    assert.equal(bookingRequests[1]?.paymentMethod, "CASH");
    await waitFor(() =>
      assert.ok(view.getByText("Your reservation is confirmed or already recorded.")),
    );
    assert.ok(view.getByRole("link", { name: "View reservation details" }));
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

test("recovery guards the exact interval of a calendar booking across a clock change", async () => {
  const { expandPitchScheduleInterval } = await import("@hooma/domain/pitch");
  const { renderHook, act, cleanup } = await import("@testing-library/react");
  const { usePitchBookingRecovery } =
    await import("../packages/frontend/src/pitch/usePitchBookingRecovery.ts");
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://localhost/pitch" });
  const keys = ["window", "document", "navigator", "HTMLElement"];
  const previous = keys.map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  try {
    for (const key of keys) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        value: (dom.window as unknown as Record<string, unknown>)[key],
      });
    }
    const timeZone = "America/Los_Angeles";
    const interval = (startMinute: number, endMinute: number) => {
      const result = expandPitchScheduleInterval({
        venueDate: "2027-11-07",
        timeZone,
        startMinute,
        endMinute,
      });
      assert.ok(result);
      return {
        startsAt: result.startsAt.toISOString(),
        expectedSession: { endsAt: result.endsAt.toISOString(), timeZone },
      };
    };
    const base = {
      placeId: "place-1",
      resourceId: "field-1",
      userId: "account-a",
      durationMinutes: 60,
      paymentMethod: "PAY_BY_PHONE" as const,
    };
    const booked = { ...base, ...interval(30, 90) };
    const overlaps = { ...base, ...interval(90, 150) };
    const adjacent = { ...base, ...interval(150, 210) };
    const endsAtStoredStart = {
      ...base,
      startsAt: "2027-11-07T06:30:00.000Z",
    };
    assert.equal(booked.expectedSession.endsAt, "2027-11-07T09:30:00.000Z");
    assert.equal(overlaps.startsAt, "2027-11-07T08:30:00.000Z");
    const noop = () => undefined;
    type HookArgs = Parameters<typeof usePitchBookingRecovery>[0];
    const args: HookArgs = {
      hoomaApi: { identity: { meOptional: async () => null } } as HookArgs["hoomaApi"],
      bookingApi: {} as HookArgs["bookingApi"],
      protectedError: (_reason, fallback) => fallback,
      quoteRequestSequence: { current: 0 },
      bookingRequestSequence: { current: 0 },
      currentSearchContext: { current: "" },
      bookingAttemptKeys: { current: new Map() },
      setBookingError: noop,
      setBookingMessage: noop,
      setCreatedBookingId: noop,
      setPendingSlot: noop,
      setAvailability: noop,
      setQuotedBooking: noop,
    };
    const view = renderHook(() => usePitchBookingRecovery(args));
    const bookingKey = "d1b1f752-f2d2-4840-8eb3-508e751c39aa";
    await act(async () => view.result.current.rememberAttempt(booked, bookingKey));
    assert.equal(view.result.current.hasUnresolvedAttempt(overlaps), true);
    assert.equal(
      view.result.current.hasUnresolvedAttempt({ ...overlaps, paymentMethod: "CASH" }),
      true,
    );
    assert.equal(view.result.current.hasUnresolvedAttempt(adjacent), false);
    assert.equal(view.result.current.hasUnresolvedAttempt(endsAtStoredStart), false);
    assert.equal(
      view.result.current.hasUnresolvedAttempt({ ...overlaps, resourceId: "another-field" }),
      false,
    );
    await act(async () => {
      view.result.current.rejectChangedQuote(booked, bookingKey);
      view.result.current.rememberAttempt(overlaps, bookingKey);
    });
    assert.equal(view.result.current.hasUnresolvedAttempt(booked), true);
  } finally {
    cleanup();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});

const slot = {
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
  hourlyRateMinor: 0,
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
