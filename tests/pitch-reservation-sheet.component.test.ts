import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  // Resolve the shared package to its source so the card and the Telegram host share one
  // dismissible-layer stack, exactly as they share one built package in the application.
  resolve(specifier, context, nextResolve) {
    if (specifier === "@hooma/frontend") {
      return {
        url: new URL("../packages/frontend/src/index.ts", import.meta.url).href,
        shortCircuit: true,
      };
    }
    if (specifier === "@hooma/frontend/shell") {
      return {
        url: new URL("../packages/frontend/src/shell.ts", import.meta.url).href,
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

const GLOBALS = [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "Element",
  "Node",
  "Event",
  "FormData",
  "KeyboardEvent",
];

type BackButtonHandler = () => void;

async function setupCalendar(
  url: string,
  bookingResponse: () => Response,
  telegramBack?: { handlers: BackButtonHandler[]; history: string[] },
  standing: unknown = { noShowWarning: null },
) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url });
  const previous = new Map(
    GLOBALS.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of GLOBALS) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const { pitchCalendarMonth, pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  const date = pitchCalendarToday("Africa/Tunis");
  const month = pitchCalendarMonth(date);
  const startsAt = `${date}T09:00:00.000Z`;
  const bookingBodies: Record<string, unknown>[] = [];
  const quoteDurations: number[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/calendar/month")) {
      return Response.json({
        resourceId: "field-a",
        resourceName: "Field A",
        month,
        timeZone: "Africa/Tunis",
        days: [{ date, status: "AVAILABLE", availableCount: 1 }],
      });
    }
    if (path.endsWith("/calendar/day")) {
      return Response.json({
        resourceId: "field-a",
        resourceName: "Field A",
        date,
        timeZone: "Africa/Tunis",
        slots: [
          {
            status: "AVAILABLE",
            startsAt,
            endsAt: `${date}T10:00:00.000Z`,
            localStart: "10:00",
            localEnd: "11:00",
            durationMinutes: 60,
            hourlyRateMinor: 0,
            slotPriceMinor: 0,
            currency: "TND",
          },
        ],
      });
    }
    if (path.endsWith("/quote")) {
      const duration = JSON.parse(String(init?.body ?? "{}")).durationMinutes as number;
      quoteDurations.push(duration);
      return Response.json({
        placeId: "place-a",
        resourceId: "field-a",
        startsAt,
        endsAt: new Date(new Date(startsAt).getTime() + duration * 60_000).toISOString(),
        durationMinutes: duration,
        amountMinor: 0,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      });
    }
    if (path.endsWith("/bookings/standing")) return Response.json(standing);
    if (path.endsWith("/bookings")) {
      bookingBodies.push(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>);
      return bookingResponse();
    }
    if (path.endsWith("/auth/session")) return Response.json({ id: "customer-1" });
    return Response.json({});
  }) as typeof fetch;
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const testing = await import("@testing-library/react");
  const { MemoryRouter, Route, Routes, useLocation } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchPlaceAvailability } =
    await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
  const { useTelegramBackButton } =
    await import("../apps/web/src/telegram/useTelegramBackButton.ts");
  const TelegramBack = () => {
    if (telegramBack) {
      const handlers = telegramBack.handlers;
      useTelegramBackButton({
        backButton: {
          show() {},
          hide() {},
          onClick: (handler: BackButtonHandler) => handlers.push(handler),
          offClick: (handler: BackButtonHandler) => {
            const index = handlers.indexOf(handler);
            if (index >= 0) handlers.splice(index, 1);
          },
        },
      } as never);
    }
    return null;
  };
  const Where = () => {
    const location = useLocation();
    return React.createElement(
      "p",
      { "data-testid": "where" },
      location.pathname + location.search,
    );
  };
  const view = testing.render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(
        MemoryRouter,
        telegramBack
          ? { initialEntries: telegramBack.history, initialIndex: telegramBack.history.length - 1 }
          : { initialEntries: [new URL(url).pathname + new URL(url).search] },
        React.createElement(Where),
        React.createElement(TelegramBack),
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: "/pitch/place-a",
            element: React.createElement(PitchPlaceAvailability, {
              placeId: "place-a",
              placeName: "Venue A",
              timeZone: "Africa/Tunis",
              resources: [{ resourceId: "field-a", name: "Field A" }],
            }),
          }),
          React.createElement(Route, {
            path: "/pitch/bookings/:id",
            element: React.createElement("p", null, "reservation page"),
          }),
        ),
      ),
    ),
  );
  return {
    ...testing,
    view,
    date,
    bookingBodies,
    quoteDurations,
    restore() {
      testing.cleanup();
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

test("reserving from the venue page happens in a card and then opens the reservation", async () => {
  const page = await setupCalendar("http://localhost/pitch/place-a", () =>
    Response.json({ id: "booking-9" }, { status: 201 }),
  );
  try {
    const { view, fireEvent, waitFor } = page;
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    const sheet = await view.findByRole("dialog");
    assert.equal(view.getByTestId("where").textContent, "/pitch/place-a");
    assert.match(sheet.textContent ?? "", /Venue A/);
    fireEvent.change(await view.findByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });
    fireEvent.click(await view.findByRole("button", { name: "Confirm free reservation" }));
    await waitFor(() =>
      assert.equal(view.getByTestId("where").textContent, "/pitch/bookings/booking-9"),
    );
    assert.equal(page.bookingBodies.length, 1);
    assert.equal(page.bookingBodies[0]?.startsAt, `${page.date}T09:00:00.000Z`);
  } finally {
    page.restore();
  }
});

test("Choose another time and Escape close the card without reserving, on the same field and date", async () => {
  const page = await setupCalendar("http://localhost/pitch/place-a", () =>
    Response.json({ id: "never" }, { status: 201 }),
  );
  try {
    const { view, fireEvent } = page;
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    await view.findByRole("dialog");
    fireEvent.click(view.getByRole("button", { name: "Choose another time" }));
    assert.equal(view.queryByRole("dialog"), null);
    fireEvent.click(view.getByRole("button", { name: "SCORE UR SPOT →" }));
    // Escape on a modal dialog reaches the page as its cancel event.
    fireEvent(await view.findByRole("dialog"), new window.Event("cancel", { cancelable: true }));
    assert.equal(view.queryByRole("dialog"), null);
    assert.equal(page.bookingBodies.length, 0);
    assert.equal(view.getByTestId("where").textContent, "/pitch/place-a");
  } finally {
    page.restore();
  }
});

test("a sold-out time shows the server reason inside the card and stays on the venue page", async () => {
  const page = await setupCalendar("http://localhost/pitch/place-a", () =>
    Response.json(
      { error: { code: "PITCH_SLOT_UNAVAILABLE", message: "That time was just taken." } },
      { status: 409 },
    ),
  );
  try {
    const { view, fireEvent, waitFor } = page;
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    fireEvent.change(await view.findByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });
    fireEvent.click(await view.findByRole("button", { name: "Confirm free reservation" }));
    await waitFor(() => assert.match(view.getByRole("alert").textContent ?? "", /just taken/));
    assert.ok(view.getByRole("dialog"));
    assert.match(view.getByTestId("where").textContent ?? "", /^\/pitch\/place-a/);
  } finally {
    page.restore();
  }
});

test("the shared back action closes an open reservation card before navigating away", async () => {
  const { dismissTopDismissibleLayer } = await import("../packages/frontend/src/index.ts");
  const handlers: BackButtonHandler[] = [];
  const page = await setupCalendar(
    "http://localhost/pitch/place-a",
    () => Response.json({ id: "never" }, { status: 201 }),
    { handlers, history: ["/pitch", "/pitch/place-a"] },
  );
  try {
    const { view, fireEvent, act, waitFor } = page;
    assert.equal(dismissTopDismissibleLayer(), false, "nothing is open yet");
    await waitFor(() => assert.equal(handlers.length, 1));
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    await view.findByRole("dialog");

    act(() => handlers[0]!());
    assert.equal(view.queryByRole("dialog"), null, "Telegram back closes the card");
    assert.equal(view.getByTestId("where").textContent, "/pitch/place-a");

    act(() => handlers[0]!());
    await waitFor(() => assert.equal(view.getByTestId("where").textContent, "/pitch"));
    assert.equal(page.bookingBodies.length, 0);
  } finally {
    page.restore();
  }
});

test("a reservation needs a valid callback phone, which is sent normalised", async () => {
  const page = await setupCalendar("http://localhost/pitch/place-a", () =>
    Response.json({ id: "booking-10" }, { status: 201 }),
  );
  try {
    const { view, fireEvent, waitFor } = page;
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    const confirm = await view.findByRole("button", { name: "Confirm free reservation" });
    fireEvent.click(confirm);
    assert.match(view.getByRole("alert").textContent ?? "", /phone number the venue can call/);
    fireEvent.change(view.getByLabelText("Your phone number"), { target: { value: "12ab" } });
    fireEvent.click(confirm);
    assert.equal(page.bookingBodies.length, 0, "no booking request without a valid phone");
    fireEvent.change(view.getByLabelText("Your phone number"), {
      target: { value: "+216 20 (123) 456" },
    });
    fireEvent.click(confirm);
    await waitFor(() => assert.equal(page.bookingBodies.length, 1));
    assert.equal(page.bookingBodies[0]?.callbackPhone, "+21620123456");
  } finally {
    page.restore();
  }
});

test("an active no-show warning is shown to the customer in the reservation card", async () => {
  const page = await setupCalendar(
    "http://localhost/pitch/place-a",
    () => Response.json({ id: "never" }, { status: 201 }),
    undefined,
    {
      noShowWarning: {
        reason: "PREVIOUS_NO_SHOW",
        issuedAt: "2030-01-01T10:00:00.000Z",
        expiresAt: "2030-01-29T10:00:00.000Z",
      },
    },
  );
  try {
    const { view, fireEvent, waitFor } = page;
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    await waitFor(() => assert.ok(view.getByText("Previous No Show")));
  } finally {
    page.restore();
  }
});

test("customer can quote two field slots and reserve the full server-priced duration", async () => {
  const page = await setupCalendar("http://localhost/pitch/place-a", () =>
    Response.json({ id: "booking-extended" }, { status: 201 }),
  );
  try {
    const { view, fireEvent, waitFor } = page;
    fireEvent.click(await view.findByRole("button", { name: "SCORE UR SPOT →" }));
    await view.findByText(/Total for 60 minutes:/);
    fireEvent.click(view.getByRole("button", { name: "Increase duration" }));
    await view.findByText(/Total for 120 minutes:/);
    assert.deepEqual(page.quoteDurations, [60, 120]);
    fireEvent.change(view.getByLabelText("Your phone number"), {
      target: { value: "+216 20 123 456" },
    });
    fireEvent.click(view.getByRole("button", { name: "Confirm free reservation" }));
    await waitFor(() => assert.equal(page.bookingBodies[0]?.durationMinutes, 120));
    await waitFor(() =>
      assert.equal(view.getByTestId("where").textContent, "/pitch/bookings/booking-extended"),
    );
  } finally {
    page.restore();
  }
});
