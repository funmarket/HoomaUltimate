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

function bookingAttemptStorageKey(input: typeof recoveryAttempt.input) {
  return `hooma:pitch:booking-attempt:v2:${encodeURIComponent(JSON.stringify(input))}`;
}

async function setupPitchPage(
  url: string,
  fetcher: typeof fetch,
  attempts: readonly (typeof recoveryAttempt)[] = [recoveryAttempt],
) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });
  dom.window.sessionStorage.setItem(
    `hooma:pitch:booking-recovery:v1:${encodeURIComponent(accountId)}`,
    JSON.stringify(attempts),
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
  const { cleanup, fireEvent, render, waitFor, within } = await import("@testing-library/react");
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
    within,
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

function sessionResponse(id = accountId): Response {
  return Response.json({
    id,
    presentation: { username: "member", displayName: "Member", photoUrl: null, bio: null },
    transports: ["web"],
    platformRoles: [],
    managerCapabilities: [],
    communities: [],
  });
}

function refreshedQuote(amountMinor: number) {
  return {
    placeId: "place-1",
    resourceId: "field-1",
    startsAt: recoveryAttempt.input.startsAt,
    endsAt: "2030-06-12T19:00:00.000Z",
    durationMinutes: 60,
    amountMinor,
    currency: "TND",
    countryCode: "TN",
    timeZone: "Africa/Tunis",
  };
}

test("booking recovery checks the original idempotent request before quote changes", async () => {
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
    page.fireEvent.click(
      (await page.view.findAllByRole("button", { name: "Retry reservation" })).at(-1)!,
    );
    await page.waitFor(() => assert.equal(bookingRequests.length, 1));
    assert.equal(bookingRequests[0]?.idempotencyKey, recoveryAttempt.idempotencyKey);
    assert.equal(bookingRequests[0]?.expectedAmountMinor, undefined);
    assert.equal(bookingRequests[0]?.expectedCurrency, undefined);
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
    page.fireEvent.click(
      (await page.view.findAllByRole("button", { name: "Retry reservation" }))[0]!,
    );
    assert.ok(await page.view.findByRole("alert"));
  } finally {
    page.cleanup();
  }
});

test("legacy free recovery requires explicit payment selection and stable accepted retry identity", async () => {
  const unrelatedAttempt = {
    ...recoveryAttempt,
    input: { ...recoveryAttempt.input, placeId: "place-2", resourceId: "field-2" },
    idempotencyKey: "d7d7ac14-d63f-4d58-9d44-57a4e64b82a2",
  };
  const bookingRequests: Record<string, unknown>[] = [];
  let quoteRequests = 0;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return sessionResponse();
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingRequests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      if (bookingRequests.length === 1) {
        return Response.json(
          { error: { code: "PITCH_BOOKING_QUOTE_REQUIRED", message: "Quote required" } },
          { status: 409 },
        );
      }
      if (bookingRequests.length === 2) {
        return Response.json(
          { error: { code: "TEMPORARY_FAILURE", message: "Try again" } },
          { status: 503 },
        );
      }
      return Response.json({ id: "booking-recovered" }, { status: 201 });
    }
    if (url.pathname.endsWith("/resources/field-1/quote")) {
      quoteRequests += 1;
      return Response.json(refreshedQuote(8200));
    }
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;
  const page = await setupPitchPage("http://localhost/pitch", fetcher, [
    recoveryAttempt,
    unrelatedAttempt,
  ]);
  const acceptedInput = {
    ...recoveryAttempt.input,
    paymentMethod: "PAY_BY_PHONE" as const,
    expectedAmountMinor: 8200,
    expectedCurrency: "TND" as const,
  };
  const originalAttemptStorageKey = bookingAttemptStorageKey(recoveryAttempt.input);
  const unrelatedAttemptStorageKey = bookingAttemptStorageKey(unrelatedAttempt.input);
  const acceptedAttemptStorageKey = bookingAttemptStorageKey(acceptedInput);
  page.dom.window.sessionStorage.setItem(originalAttemptStorageKey, recoveryAttempt.idempotencyKey);
  page.dom.window.sessionStorage.setItem(
    unrelatedAttemptStorageKey,
    unrelatedAttempt.idempotencyKey,
  );

  try {
    page.fireEvent.click(
      (await page.view.findAllByRole("button", { name: "Retry reservation" }))[0]!,
    );
    await page.waitFor(() => assert.equal(quoteRequests, 1));
    assert.equal(
      bookingRequests.length,
      1,
      "the quote lookup must not submit a replacement booking",
    );
    assert.match(page.view.getByRole("status").textContent ?? "", /8\.2.*TND/i);
    const method = page.view.getByRole("combobox", { name: "Payment arrangement" });
    const confirm = page.view.getByRole("button", { name: "Confirm updated price" });
    assert.equal((confirm as HTMLButtonElement).disabled, true);

    page.fireEvent.change(method, { target: { value: "PAY_BY_PHONE" } });
    assert.equal((confirm as HTMLButtonElement).disabled, false);
    assert.equal(bookingRequests.length, 1, "selecting payment must not submit automatically");
    page.fireEvent.click(confirm);
    await page.waitFor(() => assert.equal(bookingRequests.length, 2));
    assert.equal(bookingRequests[1]?.paymentMethod, "PAY_BY_PHONE");
    assert.equal(bookingRequests[1]?.expectedAmountMinor, 8200);
    assert.equal(bookingRequests[1]?.expectedCurrency, "TND");
    assert.notEqual(bookingRequests[1]?.idempotencyKey, recoveryAttempt.idempotencyKey);

    const storedAfterAcceptance = JSON.parse(
      page.dom.window.sessionStorage.getItem(
        `hooma:pitch:booking-recovery:v1:${encodeURIComponent(accountId)}`,
      ) ?? "[]",
    ) as Array<{ idempotencyKey: string }>;
    assert.deepEqual(
      storedAfterAcceptance.map(({ idempotencyKey }) => idempotencyKey).sort(),
      [unrelatedAttempt.idempotencyKey, bookingRequests[1]?.idempotencyKey].sort(),
    );
    assert.equal(page.dom.window.sessionStorage.getItem(originalAttemptStorageKey), null);
    assert.equal(
      page.dom.window.sessionStorage.getItem(acceptedAttemptStorageKey),
      bookingRequests[1]?.idempotencyKey,
    );
    assert.equal(
      page.dom.window.sessionStorage.getItem(unrelatedAttemptStorageKey),
      unrelatedAttempt.idempotencyKey,
    );

    page.fireEvent.click(
      (await page.view.findAllByRole("button", { name: "Retry reservation" })).at(-1)!,
    );
    await page.waitFor(() => assert.equal(bookingRequests.length, 3));
    assert.deepEqual(
      bookingRequests[2],
      bookingRequests[1],
      "same accepted attempt reuses its key and fields",
    );
    const storedAfterSuccess = JSON.parse(
      page.dom.window.sessionStorage.getItem(
        `hooma:pitch:booking-recovery:v1:${encodeURIComponent(accountId)}`,
      ) ?? "[]",
    ) as Array<{ idempotencyKey: string }>;
    assert.deepEqual(
      storedAfterSuccess.map(({ idempotencyKey }) => idempotencyKey),
      [unrelatedAttempt.idempotencyKey],
    );
  } finally {
    page.cleanup();
  }
});

test("paid-to-free recovery omits the previously selected payment method", async () => {
  const paidAttempt = {
    ...recoveryAttempt,
    input: {
      ...recoveryAttempt.input,
      paymentMethod: "CASH" as const,
      expectedAmountMinor: 5000,
      expectedCurrency: "TND" as const,
    },
  };
  const bookingRequests: Record<string, unknown>[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return sessionResponse();
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingRequests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return bookingRequests.length === 1
        ? Response.json(
            { error: { code: "PITCH_BOOKING_PRICE_CHANGED", message: "The price changed" } },
            { status: 409 },
          )
        : Response.json({ id: "booking-free" }, { status: 201 });
    }
    if (url.pathname.endsWith("/resources/field-1/quote")) return Response.json(refreshedQuote(0));
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;
  const page = await setupPitchPage("http://localhost/pitch", fetcher, [paidAttempt]);

  try {
    page.fireEvent.click(
      (await page.view.findAllByRole("button", { name: "Retry reservation" })).at(-1)!,
    );
    await page.waitFor(() => assert.equal(bookingRequests.length, 1));
    const confirm = await page.view.findByRole("button", { name: "Confirm updated price" });
    page.fireEvent.click(confirm);
    await page.waitFor(() => assert.equal(bookingRequests.length, 2));
    assert.equal(bookingRequests[1]?.expectedAmountMinor, 0);
    assert.equal(bookingRequests[1]?.expectedCurrency, "TND");
    assert.equal(bookingRequests[1]?.paymentMethod, undefined);
    assert.notEqual(bookingRequests[1]?.idempotencyKey, bookingRequests[0]?.idempotencyKey);
  } finally {
    page.cleanup();
  }
});

test("a refreshed paid quote preserves an existing payment method", async () => {
  const paidAttempt = {
    ...recoveryAttempt,
    input: { ...recoveryAttempt.input, paymentMethod: "CASH" as const },
  };
  const bookingRequests: Record<string, unknown>[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return sessionResponse();
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingRequests.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return bookingRequests.length === 1
        ? Response.json(
            { error: { code: "PITCH_BOOKING_QUOTE_REQUIRED", message: "Quote required" } },
            { status: 409 },
          )
        : Response.json({ id: "booking-paid" }, { status: 201 });
    }
    if (url.pathname.endsWith("/resources/field-1/quote"))
      return Response.json(refreshedQuote(8200));
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;
  const page = await setupPitchPage("http://localhost/pitch", fetcher, [paidAttempt]);

  try {
    page.fireEvent.click(await page.view.findByRole("button", { name: "Retry reservation" }));
    await page.waitFor(() => assert.equal(bookingRequests.length, 1));
    const confirm = await page.view.findByRole("button", { name: "Confirm updated price" });
    assert.equal(page.view.queryByRole("combobox", { name: "Payment arrangement" }), null);
    page.fireEvent.click(confirm);
    await page.waitFor(() => assert.equal(bookingRequests.length, 2));
    assert.equal(bookingRequests[1]?.paymentMethod, "CASH");
    assert.equal(bookingRequests[1]?.expectedAmountMinor, 8200);
  } finally {
    page.cleanup();
  }
});

test("recovery rejects an account mismatch without creating a booking", async () => {
  const bookingRequests: unknown[] = [];
  let sessionRequests = 0;
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) {
      sessionRequests += 1;
      return sessionResponse(sessionRequests === 1 ? accountId : "account-b");
    }
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
      bookingRequests.push(init?.body);
      return Response.json({ id: "unexpected" }, { status: 201 });
    }
    if (url.pathname.endsWith("/api/public/v1/pitch")) return Response.json([]);
    return Response.json({ slides: [] });
  }) as typeof fetch;
  const page = await setupPitchPage("http://localhost/pitch", fetcher);

  try {
    page.fireEvent.click(await page.view.findByRole("button", { name: "Retry reservation" }));
    await page.waitFor(() =>
      assert.match(page.view.getByRole("alert").textContent ?? "", /account/i),
    );
    assert.equal(bookingRequests.length, 0);
  } finally {
    page.cleanup();
  }
});
