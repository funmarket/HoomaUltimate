import assert from "node:assert/strict";
import test from "node:test";

test("public Pitch search restores its URL filters and preserves booking intent through sign-in", async () => {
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
  const requests: string[] = [];
  let signInHref = "";
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(`${url.pathname}${url.search}`);
    if (url.pathname.endsWith("/pitch/search")) {
      return Response.json({ items: [availableSlot()], nextCursor: null });
    }
    if (url.pathname.endsWith("/resources/field-1/quote")) {
      return Response.json({
        placeId: "place-1",
        resourceId: "field-1",
        startsAt: "2030-06-12T18:00:00.000Z",
        endsAt: "2030-06-12T19:00:00.000Z",
        durationMinutes: 60,
        amountMinor: 0,
        currency: "TND",
        countryCode: "TN",
        timeZone: "Africa/Tunis",
      });
    }
    if (url.pathname.endsWith("/resources/field-1/bookings")) {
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

    await waitFor(() => assert.ok(view.getByRole("button", { name: "Reserve this time" })));
    assert.equal((view.getByLabelText("Location or Houma") as HTMLInputElement).value, "Tunis");
    assert.equal((view.getByLabelText("Format") as HTMLSelectElement).value, "FIVE_V_FIVE");
    assert.ok(
      requests.some((path) => path.includes("q=Tunis") && path.includes("date=2030-06-12")),
    );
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

    fireEvent.click(view.getByRole("button", { name: "Reserve this time" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: "Confirm free reservation" })));
    fireEvent.click(view.getByRole("button", { name: "Confirm free reservation" }));
    await waitFor(() => assert.ok(signInHref));
    const returnTo = new URLSearchParams(signInHref.split("?")[1]).get("returnTo");
    assert.ok(returnTo?.startsWith("/pitch?"));
    assert.ok(returnTo?.includes("q=Tunis"));
    assert.ok(returnTo?.includes("bookResource=field-1"));
    assert.ok(returnTo?.includes("bookStartsAt="));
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
