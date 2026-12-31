import assert from "node:assert/strict";
import test from "node:test";

test("public Pitch search restores its URL filters and preserves booking intent through sign-in", async () => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch?date=2030-06-12&q=Tunis&format=FIVE_V_FIVE&fromTime=18%3A00&toTime=20%3A00&bookResource=field-1&bookStartsAt=2030-06-12T18%3A00%3A00.000Z",
  });
  const keys = [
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
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const requests: string[] = [];
  const bookingBodies: Record<string, unknown>[] = [];
  let quoteAmountMinor = 0;
  let signInHref = "";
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
    if (url.pathname.endsWith("/pitch/search")) {
      return Response.json({ items: [availableSlot()], nextCursor: null });
    }
    if (url.pathname.endsWith("/api/public/v1/pitch/place-1")) {
      return Response.json({
        id: "pitch-1",
        place: {
          id: "place-1",
          name: "Venue",
          phone: "+216 71 000 000",
          imageUrl: null,
          images: [],
        },
      });
    }
    if (url.pathname.endsWith("/resources/field-1/quote")) {
      return Response.json({
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: "2030-06-12T18:00:00.000Z",
        endsAt: "2030-06-12T19:00:00.000Z",
        durationMinutes: 60,
        amountMinor: quoteAmountMinor,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      });
    }
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return Response.json(
        { error: { code: "AUTH_REQUIRED", message: "Sign in required" } },
        { status: 401 },
      );
    }
    if (url.pathname.endsWith("/pitch")) return Response.json([]);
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
    const transport = {
      baseUrl: "http://localhost",
      onAuthenticationRequired: () => {
        signInHref = `/login?returnTo=${encodeURIComponent(window.location.pathname + window.location.search)}`;
      },
    };
    const view = render(
      React.createElement(
        BrowserRouter,
        null,
        React.createElement(HoomaFrontendProvider, { transport }, React.createElement(PitchPage)),
      ),
    );

    await waitFor(() => assert.ok(view.getByRole("button", { name: "Continue booking" })));
    assert.ok(view.getByRole("link", { name: "My bookings" }));
    assert.equal((view.getByLabelText("Location or Houma") as HTMLInputElement).value, "Tunis");
    assert.equal((view.getByLabelText("Format") as HTMLSelectElement).value, "FIVE_V_FIVE");
    assert.ok(
      requests.some((path) => path.includes("q=Tunis") && path.includes("date=2030-06-12")),
    );
    assert.ok(requests.some((path) => path.includes("resourceId=field-1")));
    assert.equal(view.queryByText(/paid|customer|confirmed free|blocked/i), null);

    fireEvent.change(view.getByLabelText("Location or Houma"), { target: { value: "Sfax" } });
    fireEvent.click(view.getByRole("button", { name: "Find available fields" }));
    await waitFor(() =>
      assert.equal((view.getByLabelText("Location or Houma") as HTMLInputElement).value, "Sfax"),
    );
    window.history.back();
    await waitFor(() =>
      assert.equal((view.getByLabelText("Location or Houma") as HTMLInputElement).value, "Tunis"),
    );

    await waitFor(() => assert.ok(view.getByRole("button", { name: "Continue booking" })));
    fireEvent.click(view.getByRole("button", { name: "Continue booking" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Confirm free reservation" })));
    fireEvent.change(view.getByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });
    fireEvent.click(view.getByRole("button", { name: "Confirm free reservation" }));
    await waitFor(() => assert.ok(signInHref));
    const returnTo = new URLSearchParams(signInHref.split("?")[1]).get("returnTo");
    assert.ok(returnTo?.startsWith("/pitch?"));
    assert.ok(returnTo?.includes("q=Tunis"));
    assert.ok(returnTo?.includes("bookResource=field-1"));
    assert.ok(returnTo?.includes("bookStartsAt="));

    fireEvent.change(view.getByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });

    fireEvent.click(view.getByRole("button", { name: "Confirm free reservation" }));
    await waitFor(() => assert.equal(bookingBodies.length, 2));
    assert.equal(bookingBodies[0]?.idempotencyKey, bookingBodies[1]?.idempotencyKey);

    fireEvent.click(view.getByRole("button", { name: "Choose another time" }));
    quoteAmountMinor = 5000;
    fireEvent.click(view.getByRole("button", { name: "Continue booking" }));
    await waitFor(() => assert.ok(view.getByRole("radio", { name: /Payment by phone/ })));
    assert.equal(view.queryByRole("link", { name: /Call now/ }), null);
    fireEvent.click(view.getByRole("radio", { name: /Payment by phone/ }));
    const call = await view.findByRole("link", { name: /Call now/ });
    assert.equal(call.getAttribute("href"), "tel:+21671000000");
    fireEvent.change(view.getByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });
    fireEvent.click(view.getByRole("button", { name: "Reserve with payment by phone" }));
    await waitFor(() => assert.equal(bookingBodies.length, 3));
    assert.equal(bookingBodies[0]?.paymentMethod, undefined);
    assert.equal(bookingBodies[1]?.paymentMethod, undefined);
    assert.equal(bookingBodies[2]?.paymentMethod, "PAY_BY_PHONE");
    assert.notEqual(bookingBodies[0]?.idempotencyKey, bookingBodies[2]?.idempotencyKey);
    const paidReturnTo = new URLSearchParams(signInHref.split("?")[1]).get("returnTo");
    assert.ok(paidReturnTo?.includes("bookPaymentMethod=PAY_BY_PHONE"));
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

test("changed server quote is displayed without automatically creating a second booking", async () => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch?date=2030-06-12&q=Tunis&format=FIVE_V_FIVE&fromTime=18%3A00&toTime=20%3A00",
  });
  const keys = [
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
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  let quoteCount = 0;
  let bookingCount = 0;
  let bookingInput: Record<string, unknown> | null = null;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/pitch/search")) {
      return Response.json({ items: [availableSlot()], nextCursor: null });
    }
    if (url.pathname.endsWith("/resources/field-1/quote")) {
      quoteCount += 1;
      return Response.json({
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: "2030-06-12T18:00:00.000Z",
        endsAt: "2030-06-12T19:00:00.000Z",
        durationMinutes: 60,
        amountMinor: quoteCount === 1 ? 0 : 3000,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      });
    }
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingCount += 1;
      bookingInput = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Response.json(
        {
          error: {
            code: "PITCH_BOOKING_PRICE_CHANGED",
            message:
              "The current price or currency changed. Review the updated quote before confirming.",
          },
        },
        { status: 409 },
      );
    }
    if (url.pathname.endsWith("/pitch")) return Response.json([]);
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
    const view = render(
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

    fireEvent.click(await view.findByRole("button", { name: "Reserve this time" }));
    fireEvent.change(await view.findByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });
    fireEvent.click(await view.findByRole("button", { name: "Confirm free reservation" }));
    await waitFor(() => assert.equal(quoteCount, 2));
    assert.equal(bookingCount, 1, "the refreshed quote must not be submitted automatically");
    assert.equal(bookingInput?.expectedAmountMinor, 0);
    assert.equal(bookingInput?.expectedCurrency, "TND");
    assert.match(view.getByText(/Total for 60 minutes/).parentElement?.textContent ?? "", /3.*TND/);
    assert.ok(view.getByRole("group", { name: "Payment arrangement" }));
    assert.ok(view.getByRole("button", { name: "Reserve with Cash" }));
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

test("rebooking carries place, field, and venue-local defaults into fresh availability and quote", async () => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/bookings/booking-1",
  });
  const keys = [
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
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const requests: { readonly path: string; readonly search: string; readonly method: string }[] =
    [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    requests.push({ path: url.pathname, search: url.search, method: init?.method ?? "GET" });
    if (url.pathname.endsWith("/api/v1/pitch/bookings/booking-1")) {
      return Response.json(completedBooking());
    }
    if (url.pathname.endsWith("/api/public/v1/pitch/search")) {
      return Response.json({ items: [availableSlot()], nextCursor: null });
    }
    if (url.pathname.endsWith("/resources/field-1/quote")) {
      return Response.json({
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: "2030-03-04T09:00:00.000Z",
        endsAt: "2030-03-04T10:00:00.000Z",
        durationMinutes: 60,
        amountMinor: 15000,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      });
    }
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { MemoryRouter, Route, Routes } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const { PitchPage } = await import("../packages/frontend/src/pitch/PitchPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/pitch/bookings/booking-1"] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/pitch/bookings/:bookingId",
              element: React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
            }),
            React.createElement(Route, { path: "/pitch", element: React.createElement(PitchPage) }),
          ),
        ),
      ),
    );

    fireEvent.click(await view.findByRole("link", { name: "Book this field again" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Reserve this time" })));
    const search = requests.find((request) => request.path.endsWith("/pitch/search"));
    assert.ok(search?.search.includes("placeId=place-1"), JSON.stringify(requests));
    assert.ok(search?.search.includes("date=2030-03-04"));
    assert.ok(search?.search.includes("fromTime=10%3A00"));
    assert.ok(search?.search.includes("toTime=11%3A00"));
    fireEvent.click(view.getByRole("button", { name: "Reserve this time" }));
    await waitFor(() => assert.ok(view.getByRole("dialog")));
    const quote = requests.find((request) => request.path.endsWith("/resources/field-1/quote"));
    assert.equal(quote?.method, "POST");
    assert.match(view.getByText(/Total for 60 minutes/).parentElement?.textContent ?? "", /15 TND/);
    assert.equal(
      requests.some((request) => request.method === "POST" && request.path.endsWith("/bookings")),
      false,
    );
    assert.equal(
      requests.some((request) => request.path.includes("/events/")),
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

function availableSlot() {
  return {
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
}

function completedBooking() {
  return {
    id: "booking-1",
    status: "COMPLETED",
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:00:00.000Z",
    durationMinutes: 60,
    quotedPriceMinor: 12000,
    quotedCurrency: "TND",
    paymentMethod: "CASH",
    paymentStatus: "PAID",
    createdAt: "2030-03-01T09:00:00.000Z",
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
      slug: "north-pitch",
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
    allowedActions: [],
    viewerRole: "CUSTOMER",
    customer: null,
  };
}

test("Pitch nearby search uses one explicit GPS fix without putting coordinates in the URL", async () => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch",
  });
  const keys = [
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
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const requests: { url: string; method: string; body?: string }[] = [];
  Object.defineProperty(dom.window.navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(success: PositionCallback) {
        success({
          coords: {
            latitude: 36.8,
            longitude: 10.18,
            accuracy: 12,
            altitude: null,
            altitudeAccuracy: null,
            heading: null,
            speed: null,
            toJSON: () => ({}),
          },
          timestamp: Date.now(),
          toJSON: () => ({}),
        } as GeolocationPosition);
      },
    },
  });
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      url: String(input),
      method: init?.method ?? "GET",
      ...(typeof init?.body === "string" ? { body: init.body } : {}),
    });
    const url = new URL(String(input));
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    if (url.pathname.endsWith("/pitch")) return Response.json([]);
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
    const view = render(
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
    fireEvent.click(await view.findByRole("button", { name: "Use my current location" }));
    await waitFor(() =>
      assert.ok(view.getByText("Searching within 25 km of your current location.")),
    );
    await waitFor(() => assert.ok(requests.some((request) => request.method === "POST")));
    const nearby = requests.find((request) => request.method === "POST");
    assert.equal(nearby?.url, "http://localhost/api/public/v1/pitch/search");
    const payload = JSON.parse(nearby?.body ?? "{}") as Record<string, unknown>;
    assert.match(String(payload.date), /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(payload, {
      date: payload.date,
      lat: 36.8,
      lng: 10.18,
      radiusKm: 25,
      limit: 50,
    });
    assert.equal(new URL(nearby?.url ?? "http://localhost").search, "");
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

test("the phone search panel collapses by default, keeps its filters and collapses after a search", async () => {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch?date=2030-06-12&format=FIVE_V_FIVE",
  });
  const keys = [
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
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const paths: string[] = [];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    paths.push(`${url.pathname}${url.search}`);
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    if (url.pathname.endsWith("/pitch")) return Response.json([]);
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
    const view = render(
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
    const toggle = await view.findByRole("button", { name: /Search & filters/ });
    assert.equal(toggle.getAttribute("aria-expanded"), "false");
    // Active filters are summarised while collapsed; Near me and My bookings stay reachable.
    assert.match(toggle.textContent ?? "", /2030-06-12 · 5v5/);
    assert.ok(view.getByRole("button", { name: "Use my current location" }));
    assert.ok(view.getByRole("link", { name: "My bookings" }));
    fireEvent.change(view.getByLabelText("Submitted by"), { target: { value: "FANHUB" } });
    await waitFor(() => {
      assert.ok(paths.some((path) => path === "/api/public/v1/pitch?submissionOrigin=FANHUB"));
      assert.ok(
        paths.some(
          (path) => path.includes("/pitch/search?") && path.includes("submissionOrigin=FANHUB"),
        ),
      );
    });
    assert.equal((view.getByLabelText("Submitted by") as HTMLSelectElement).value, "FANHUB");

    fireEvent.click(toggle);
    assert.equal(toggle.getAttribute("aria-expanded"), "true");
    fireEvent.change(view.getByLabelText("Location or Houma"), { target: { value: "Sfax" } });
    fireEvent.click(toggle);
    fireEvent.click(toggle);
    // The single canonical form stays mounted, so edits survive collapsing and reopening.
    assert.equal((view.getByLabelText("Location or Houma") as HTMLInputElement).value, "Sfax");

    fireEvent.click(view.getByRole("button", { name: "Find available fields" }));
    // A search remounts the form from the URL filters, so read the control afresh.
    await waitFor(() => {
      const current = view.getByRole("button", { name: /Search & filters/ });
      assert.equal(current.getAttribute("aria-expanded"), "false");
      assert.match(current.textContent ?? "", /Sfax/);
      assert.equal((view.getByLabelText("Submitted by") as HTMLSelectElement).value, "FANHUB");
    });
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
