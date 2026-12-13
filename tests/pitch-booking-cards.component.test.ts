import assert from "node:assert/strict";
import test from "node:test";

function booking(
  viewerRole: "CUSTOMER" | "OWNER",
  status = "ACTIVE",
  paymentStatus = "UNPAID",
  additionalActions: string[] = [],
  playEventId: string | null = null,
) {
  const common = {
    id: "booking-1",
    status,
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:00:00.000Z",
    durationMinutes: 60,
    quotedPriceMinor: 12000,
    quotedCurrency: "TND",
    paymentMethod: "PAY_BY_PHONE",
    paymentStatus,
    createdAt: "2030-03-01T09:00:00.000Z",
    playEventId,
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
      phone: "+216 20 000 000",
      websiteUrl: null,
      email: null,
    },
    allowedActions: viewerRole === "OWNER" ? ["MARK_PAID"] : additionalActions,
  } as const;
  return viewerRole === "OWNER"
    ? {
        ...common,
        viewerRole,
        customer: { username: "customer1", displayName: "Customer One", photoUrl: null },
      }
    : { ...common, viewerRole, customer: null };
}

async function installDom(url: string) {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url,
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  return {
    dom,
    React,
    restore() {
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
      else Reflect.deleteProperty(globalThis, "React");
      dom.window.close();
    },
  };
}

test("My Bookings opens private booking detail without customer self-confirmation", async () => {
  const environment = await installDom("http://localhost/pitch/bookings");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    const body = path.endsWith("/mine")
      ? { items: [booking("CUSTOMER")], nextCursor: null }
      : booking("CUSTOMER");
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter, Route, Routes } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchMyBookingsPage } =
      await import("../packages/frontend/src/pitch/PitchMyBookingsPage.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/pitch/bookings"] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/pitch/bookings",
              element: React.createElement(PitchMyBookingsPage),
            }),
            React.createElement(Route, {
              path: "/pitch/bookings/:bookingId",
              element: React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
            }),
          ),
        ),
      ),
    );
    await waitFor(() => assert.ok(view.getByText("North field")));
    fireEvent.click(view.getByRole("link", { name: /view booking details/i }));
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "North Pitch" })));
    assert.ok(view.getByText("Confirmed · unpaid"));
    assert.ok(view.getByText("Payment by phone"));
    assert.equal(view.queryByText("Customer One"), null);
    assert.equal(view.queryByRole("button", { name: /confirm payment received/i }), null);
    assert.equal(view.queryByRole("link", { name: "Book this field again" }), null);
    assert.equal(view.queryByRole("link", { name: "Open for players" }), null);
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("customer receives a Find players link only when the server advertises the handoff", async () => {
  const environment = await installDom("http://localhost/pitch/bookings/booking-1");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(booking("CUSTOMER", "ACTIVE", "PAID", ["FIND_PLAYERS"])), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  try {
    const { cleanup, render } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
        ),
      ),
    );
    const link = await view.findByRole("link", { name: "Open for players" });
    const url = new URL(link.getAttribute("href")!, "http://localhost");
    assert.equal(url.pathname, "/events/new");
    assert.equal(url.searchParams.get("type"), "PLAY");
    assert.equal(url.searchParams.get("placeId"), "place-1");
    assert.equal(url.searchParams.get("startsAt"), "2030-03-04T09:00:00.000Z");
    assert.equal(url.searchParams.get("endsAt"), "2030-03-04T10:00:00.000Z");
    assert.equal(url.searchParams.get("timezone"), "Africa/Tunis");
    assert.equal(url.searchParams.get("bookingId"), "booking-1");
    const directions = view.getByRole("link", { name: /Directions to North Pitch/ });
    assert.match(directions.getAttribute("href") ?? "", /^https:\/\/www\.openstreetmap\.org\//);
    assert.equal(directions.getAttribute("rel"), "noopener noreferrer");
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("a reservation with an open game links to it instead of offering to open another", async () => {
  const environment = await installDom("http://localhost/pitch/bookings/booking-1");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify(booking("CUSTOMER", "ACTIVE", "PAID", ["FIND_PLAYERS"], "event-9")),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;
  try {
    const { cleanup, render } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
        ),
      ),
    );
    const link = await view.findByRole("link", { name: "View game" });
    assert.equal(link.getAttribute("href"), "/events/event-9");
    assert.equal(view.queryByRole("link", { name: "Open for players" }), null);
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("a just-created reservation shows an honest SPOT Secured banner and a Pitch back link", async () => {
  const environment = await installDom("http://localhost/pitch/bookings/booking-1");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(booking("CUSTOMER", "ACTIVE", "UNPAID")), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  try {
    const { cleanup, render } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const renderDetail = (entry: unknown) =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(
            MemoryRouter,
            { initialEntries: [entry as string] },
            React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
          ),
        ),
      );
    let view = renderDetail({
      pathname: "/pitch/bookings/booking-1",
      state: { pitchBooked: true, bookingId: "booking-1" },
    });
    await view.findByText("SPOT Secured");
    assert.match(view.getByRole("status").textContent ?? "", /venue will call you/);
    assert.doesNotMatch(view.container.textContent ?? "", /paid by|payment received/i);
    assert.equal(view.getByRole("link", { name: "‹ Pitch" }).getAttribute("href"), "/pitch");
    cleanup();

    view = renderDetail("/pitch/bookings/booking-1");
    await view.findByRole("heading", { name: "North Pitch" });
    assert.equal(view.queryByText("SPOT Secured"), null);
    assert.ok(view.getByRole("link", { name: "← My bookings" }));
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("a created reservation stays acknowledged when its detail read fails, and never invites a second attempt", async () => {
  const environment = await installDom("http://localhost/pitch/bookings/booking-1");
  const originalFetch = globalThis.fetch;
  let reads = 0;
  globalThis.fetch = (async () => {
    reads += 1;
    if (reads === 1) return Response.json({ error: { message: "Server error" } }, { status: 500 });
    return Response.json(booking("CUSTOMER", "ACTIVE", "UNPAID"));
  }) as typeof fetch;
  try {
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const renderDetail = (state: unknown) =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(
            MemoryRouter,
            { initialEntries: [{ pathname: "/pitch/bookings/booking-1", state }] },
            React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
          ),
        ),
      );
    const view = renderDetail({ pitchBooked: true, bookingId: "booking-1" });
    const status = await view.findByText(/Your reservation was saved/);
    assert.match(status.parentElement?.textContent ?? "", /SPOT Secured/);
    assert.equal(view.queryByText("Booking unavailable"), null);
    assert.equal(view.queryByRole("alert"), null);
    assert.doesNotMatch(view.container.textContent ?? "", /paid|confirmed/i);
    fireEvent.click(view.getByRole("button", { name: "Load reservation details" }));
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "North Pitch" })));
    assert.match(view.getByRole("status").textContent ?? "", /venue will call you/);
    cleanup();

    // Navigation state for another booking, or none, is never trusted as acknowledgement.
    reads = 0;
    for (const state of [{ pitchBooked: true, bookingId: "someone-else" }, undefined]) {
      reads = 0;
      const other = renderDetail(state);
      await other.findByText("Booking unavailable");
      assert.equal(other.queryByText(/Your reservation was saved/), null);
      cleanup();
    }
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("booking detail exposes receipt confirmation only when the owner projection allows it", async () => {
  const environment = await installDom("http://localhost/pitch/bookings/booking-1");
  const originalFetch = globalThis.fetch;
  const methods: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    methods.push(`${init?.method ?? "GET"} ${url.pathname}`);
    const body = url.pathname.endsWith("/payment-confirmation")
      ? { kind: "CONFIRMED" }
      : booking("OWNER");
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
        ),
      ),
    );
    await waitFor(() => assert.ok(view.getByText("Customer One")));
    fireEvent.click(view.getByRole("button", { name: "Confirm payment received" }));
    await waitFor(() =>
      assert.ok(methods.includes("POST /api/v1/pitch/bookings/booking-1/payment-confirmation")),
    );
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("completed customer booking can rebook and cannot be shared", async () => {
  const environment = await installDom("http://localhost/pitch/bookings/booking-1");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(booking("CUSTOMER", "COMPLETED")), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  try {
    const { cleanup, render, waitFor } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
        ),
      ),
    );
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "North Pitch" })));
    const rebook = view.getByRole("link", { name: "Book this field again" });
    const rebookUrl = new URL(rebook.getAttribute("href")!, "http://localhost");
    assert.equal(rebookUrl.pathname, "/pitch");
    assert.equal(rebookUrl.searchParams.get("placeId"), "place-1");
    assert.equal(rebookUrl.searchParams.get("rebookResourceId"), "field-1");

    assert.equal(view.queryByRole("button", { name: "Share booking" }), null);
    assert.equal(view.queryByText("Customer One"), null);
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("a live customer reservation offers in-app venue directions when the venue has coordinates", async () => {
  const environment = await installDom("http://localhost/pitch/bookings/booking-1");
  const originalFetch = globalThis.fetch;
  const withCoordinates = (status: string) => {
    const item = booking("CUSTOMER", status);
    return { ...item, place: { ...item.place, latitude: 36.8, longitude: 10.18 } };
  };
  let current = withCoordinates("ACTIVE");
  globalThis.fetch = (async () =>
    new Response(JSON.stringify(current), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  try {
    const { cleanup, render } = await import("@testing-library/react");
    const React = environment.React;
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchBookingDetailPage } =
      await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
    const mount = () =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(
            MemoryRouter,
            null,
            React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
          ),
        ),
      );
    let view = mount();
    await view.findByRole("heading", { name: "North Pitch" });
    assert.ok(view.getByText("Venue map and directions"));
    assert.equal(view.queryByRole("link", { name: /Directions to North Pitch/ }), null);
    cleanup();

    current = withCoordinates("CANCELLED");
    view = mount();
    await view.findByRole("heading", { name: "North Pitch" });
    assert.equal(view.queryByText("Venue map and directions"), null);
    assert.ok(view.getByRole("link", { name: /Directions to North Pitch/ }));
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});
