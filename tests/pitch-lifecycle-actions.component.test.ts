import type * as ReactTypes from "react";
import assert from "node:assert/strict";
import test from "node:test";

type Role = "CUSTOMER" | "OWNER";

function booking(viewerRole: Role, actions: string[], extra: Record<string, unknown> = {}) {
  return {
    id: "booking-1",
    status: "ACTIVE",
    startsAt: "2030-03-04T09:00:00.000Z",
    endsAt: "2030-03-04T10:00:00.000Z",
    durationMinutes: 60,
    quotedPriceMinor: 12000,
    quotedCurrency: "TND",
    paymentMethod: "CASH",
    paymentStatus: "UNPAID",
    createdAt: "2030-03-01T09:00:00.000Z",
    confirmedAt: null,
    cancelReason: null,
    cancelledByRole: null,
    noShowAt: null,
    callbackPhone: "+21620000000",
    viewerRole,
    resource: { id: "field-1", name: "North field" },
    place: {
      id: "place-1",
      name: "North Pitch",
      phone: "+216 71 000 000",
      timeZone: "Africa/Tunis",
    },
    customer: null,
    allowedActions: actions,
    ...extra,
  };
}

async function installDom() {
  const dom = new (await import("jsdom")).JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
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
    React,
    restore() {
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      Reflect.deleteProperty(globalThis, "React");
      dom.window.close();
    },
  };
}

async function mount(element: (react: typeof ReactTypes) => unknown) {
  const environment = await installDom();
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const React = environment.React;
  const view = testing.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      element(React) as never,
    ),
  );
  return { ...testing, view, environment };
}

test("owner sees call, confirm, cancel with a reason, and no-show behind a second tap", async () => {
  const requests: Array<{ path: string; method: string; body: unknown }> = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    requests.push({
      path: new URL(String(input)).pathname,
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : null,
    });
    return new Response(JSON.stringify(booking("OWNER", [])), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  let changed = 0;
  const { PitchBookingActions } =
    await import("../packages/frontend/src/pitch/PitchBookingActions.tsx");
  const { view, fireEvent, waitFor, cleanup, environment } = await mount((React) =>
    React.createElement(PitchBookingActions, {
      booking: booking("OWNER", [
        "CONFIRM_BOOKING",
        "CANCEL_BOOKING",
        "MARK_NO_SHOW",
        "WITHDRAW_NO_SHOW",
      ]) as never,
      onChanged: () => {
        changed += 1;
      },
    }),
  );
  try {
    assert.equal(
      view.getByRole("link", { name: /Call customer/ }).getAttribute("href"),
      "tel:+21620000000",
    );
    fireEvent.click(view.getByRole("button", { name: "Confirm reservation" }));
    await waitFor(() => assert.equal(changed, 1));
    assert.ok(
      requests.some((request) => request.path.endsWith("/bookings/booking-1/confirmation")),
    );

    fireEvent.click(view.getByRole("button", { name: "Record no-show" }));
    assert.ok(view.getByText(/Previous No Show warning for 28 days/));
    assert.equal(requests.filter((request) => request.path.endsWith("/no-show")).length, 0);
    fireEvent.click(view.getByRole("button", { name: "Not now" }));

    fireEvent.click(view.getByRole("button", { name: "Cancel reservation" }));
    fireEvent.click(view.getByRole("button", { name: "Keep reservation" }));
    fireEvent.click(view.getByRole("button", { name: "Withdraw yellow card" }));
    assert.equal(requests.filter((request) => request.method === "DELETE").length, 0);
    fireEvent.click(view.getByRole("button", { name: "Withdraw warning" }));
    await waitFor(() => assert.equal(changed, 2));
    assert.ok(
      requests.some((request) => request.method === "DELETE" && request.path.endsWith("/no-show")),
    );

    fireEvent.click(view.getByRole("button", { name: "Cancel reservation" }));
    fireEvent.change(view.getByLabelText("Reason"), { target: { value: "CUSTOMER_UNREACHABLE" } });
    fireEvent.click(view.getByRole("button", { name: "Yes, cancel" }));
    await waitFor(() => assert.equal(changed, 3));
    assert.deepEqual(requests.find((request) => request.path.endsWith("/cancellation"))?.body, {
      reason: "CUSTOMER_UNREACHABLE",
    });
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("customer cancels only after a second tap that says refunds are between customer and venue", async () => {
  const requests: string[] = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requests.push(new URL(String(input)).pathname);
    return new Response(JSON.stringify(booking("CUSTOMER", [])), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const { PitchBookingActions } =
    await import("../packages/frontend/src/pitch/PitchBookingActions.tsx");
  const { view, fireEvent, waitFor, cleanup, environment } = await mount((React) =>
    React.createElement(PitchBookingActions, {
      booking: booking("CUSTOMER", ["CANCEL_BOOKING"]) as never,
      onChanged: () => undefined,
    }),
  );
  try {
    assert.equal(
      view.getByRole("link", { name: /Call venue/ }).getAttribute("href"),
      "tel:+21671000000",
    );
    assert.equal(view.queryByRole("button", { name: "Confirm reservation" }), null);
    fireEvent.click(view.getByRole("button", { name: "Cancel reservation" }));
    assert.ok(view.getByText(/refund is between you and the venue/i));
    assert.equal(requests.length, 0);
    fireEvent.click(view.getByRole("button", { name: "Yes, cancel" }));
    await waitFor(() => assert.ok(requests.some((path) => path.endsWith("/cancellation"))));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});

test("the yellow card shows the Previous No Show warning with its end date, and nothing without one", async () => {
  const originalFetch = globalThis.fetch;
  let warning: { expiresAt: string } | null = { expiresAt: "2030-04-01T00:00:00.000Z" };
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ noShowWarning: warning }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })) as typeof fetch;
  const { PitchStandingNotice } =
    await import("../packages/frontend/src/pitch/PitchYellowCard.tsx");
  const first = await mount((React) => React.createElement(PitchStandingNotice));
  try {
    await first.waitFor(() => assert.ok(first.view.getByText("Previous No Show")));
    assert.ok(first.view.container.querySelector("svg.pitch-yellow-card__icon"));
  } finally {
    first.cleanup();
    first.environment.restore();
  }
  warning = null;
  const second = await mount((React) => React.createElement(PitchStandingNotice));
  try {
    await new Promise((resolve) => setTimeout(resolve, 30));
    assert.equal(second.view.queryByText("Previous No Show"), null);
  } finally {
    second.cleanup();
    globalThis.fetch = originalFetch;
    second.environment.restore();
  }
});

test("the booker shares a booking through a share link and can stop sharing", async () => {
  const calls: string[] = [];
  const originalFetch = globalThis.fetch;
  const token = "t".repeat(43);
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? "GET";
    calls.push(`${method} ${path}`);
    const body = path.endsWith("/share")
      ? method === "POST"
        ? { token, path: `/pitch/shared/${token}` }
        : method === "DELETE"
          ? {}
          : { active: false }
      : booking("CUSTOMER", ["CANCEL_BOOKING"]);
    return new Response(JSON.stringify(body), {
      status: method === "POST" ? 201 : 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  const copied: string[] = [];
  const { PitchBookingDetailPage } =
    await import("../packages/frontend/src/pitch/PitchBookingDetailPage.tsx");
  const { MemoryRouter } = await import("react-router-dom");
  const { view, fireEvent, waitFor, cleanup, environment } = await mount((React) =>
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(PitchBookingDetailPage, { bookingId: "booking-1" }),
    ),
  );
  Object.defineProperty(globalThis.navigator, "clipboard", {
    configurable: true,
    value: { writeText: async (text: string) => void copied.push(text) },
  });
  try {
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Share booking" })));
    assert.equal(view.queryByRole("button", { name: "Stop sharing" }), null);
    fireEvent.click(view.getByRole("button", { name: "Share booking" }));
    await waitFor(() => assert.ok(view.getByText("Share link copied.")));
    assert.equal(copied[0], `http://localhost/pitch/shared/${token}`);
    assert.ok(!copied[0]!.includes("booking-1"), "the link never carries the booking id");
    fireEvent.click(view.getByRole("button", { name: "Stop sharing" }));
    await waitFor(() => assert.ok(calls.includes("DELETE /api/v1/pitch/bookings/booking-1/share")));
    await waitFor(() => assert.equal(view.queryByRole("button", { name: "Stop sharing" }), null));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    environment.restore();
  }
});
