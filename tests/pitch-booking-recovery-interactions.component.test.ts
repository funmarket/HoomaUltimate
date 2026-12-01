import assert from "node:assert/strict";
import test from "node:test";

const accountId = "account-a";
const recoveryAttempt = {
  input: {
    userId: accountId,
    placeId: "place-1",
    resourceId: "field-1",
    startsAt: "2030-06-12T18:00:00.000Z",
    durationMinutes: 60,
    paymentMethod: null,
  },
  idempotencyKey: "b4493e8f-b809-4fca-9648-8f571a150f39",
};

async function setupPitchPage(url: string, fetcher: typeof fetch) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });
  dom.window.sessionStorage.setItem(
    `hooma:pitch:booking-recovery:v1:${encodeURIComponent(accountId)}`,
    JSON.stringify([recoveryAttempt]),
  );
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
  for (const key of globals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = fetcher;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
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

  return {
    dom,
    view,
    fireEvent,
    waitFor,
    cleanup: () => {
      cleanup();
      globalThis.fetch = originalFetch;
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

function sessionResponse(): Response {
  return Response.json({
    id: accountId,
    presentation: { username: "member", displayName: "Member", photoUrl: null, bio: null },
    transports: ["web"],
    platformRoles: [],
    managerCapabilities: [],
    communities: [],
  });
}

test("booking recovery shows success and reservation details without search parameters", async () => {
  const bookingRequests: Record<string, unknown>[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return sessionResponse();
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingRequests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return Response.json({ id: "booking-recovered" });
    }
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;
  const page = await setupPitchPage("http://localhost/pitch", fetcher);

  try {
    page.fireEvent.click(await page.view.findByRole("button", { name: "Retry reservation" }));
    await page.waitFor(() => assert.equal(bookingRequests.length, 1));
    assert.ok(await page.view.findByText("Your reservation is confirmed or already recorded."));
    assert.ok(page.view.getByRole("link", { name: "View reservation details" }));
  } finally {
    page.cleanup();
  }
});

test("booking recovery shows a failure without search parameters", async () => {
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return sessionResponse();
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      return Response.json({ message: "Reservation could not be checked" }, { status: 503 });
    }
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;
  const page = await setupPitchPage("http://localhost/pitch", fetcher);

  try {
    page.fireEvent.click(await page.view.findByRole("button", { name: "Retry reservation" }));
    assert.ok(await page.view.findByRole("alert"));
  } finally {
    page.cleanup();
  }
});
