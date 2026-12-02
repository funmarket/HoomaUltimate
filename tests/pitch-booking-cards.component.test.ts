import assert from "node:assert/strict";
import test from "node:test";

function booking(viewerRole: "CUSTOMER" | "OWNER") {
  const common = {
    id: "booking-1",
    status: "ACTIVE",
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:00:00.000Z",
    durationMinutes: 60,
    quotedPriceMinor: 12000,
    quotedCurrency: "TND",
    paymentMethod: "PAY_BY_PHONE",
    paymentStatus: "UNPAID",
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
      phone: "+216 20 000 000",
      websiteUrl: null,
      email: null,
    },
    allowedActions: viewerRole === "OWNER" ? ["MARK_PAID"] : [],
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
    assert.ok(view.getByText("Reserved · unpaid"));
    assert.ok(view.getByText("Payment by phone"));
    assert.equal(view.queryByText("Customer One"), null);
    assert.equal(view.queryByRole("button", { name: /confirm payment received/i }), null);
    cleanup();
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
