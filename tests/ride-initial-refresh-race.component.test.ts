import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function offer(label: string) {
  return {
    id: label,
    status: "OPEN",
    context: "GENERAL",
    destination: { type: "CUSTOM", label },
    originAreaLabel: "Tunis",
    departureAt: "2030-01-01T10:00:00.000Z",
    totalSeats: 2,
    availableSeats: 1,
    compensationTerms: { type: "FREE" },
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [],
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

function rideRequest(label: string) {
  return {
    id: label,
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label },
    pickupAreaLabel: "Tunis",
    desiredDepartureAt: "2030-01-01T10:00:00.000Z",
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: "2030-01-02T10:00:00.000Z",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

function mine(label: string) {
  return {
    offers: {
      items: [
        { ...offer(label), driverUserId: "driver-1", participations: [], participationCount: 0 },
      ],
      nextCursor: null,
    },
    requests: {
      items: [
        {
          ...rideRequest(label),
          requesterUserId: "owner-1",
          audience: { scope: "GLOBAL" },
          pickupLocation: null,
        },
      ],
      nextCursor: null,
    },
    participations: { items: [], nextCursor: null },
  };
}

async function renderWithDeferredInitial(kind: string, responseStatus = 200) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    FormData: dom.window.FormData,
  };
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  Object.defineProperty(dom.window.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const components = await Promise.all([
    import("../packages/frontend/src/rides/RideGatewayPage"),
    import("../packages/frontend/src/rides/RideOffersPage"),
    import("../packages/frontend/src/rides/RideRequestsPage"),
    import("../packages/frontend/src/rides/RideMinePage"),
    import("../packages/frontend/src/rides/RideRequestCreatePage"),
  ]);
  const initial = deferred<Response>();
  const calls = new Map<string, number>();
  let failNextRead = false;
  let failNextCollection: "offers" | "requests" | null = null;
  const matchingRideReads = (url: string) =>
    url.includes("/api/public/v1/rides/offers?") ||
    url.includes("/api/public/v1/rides/requests?") ||
    url.includes("/api/v1/rides/mine?");
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/api/public/v1/banners/")) return json({ error: { message: "off" } }, 404);
    // The Active Ride entry point reads the same endpoints with selection=active; it is not the page read.
    if (url.includes("/api/v1/rides/mine?") && url.includes("selection=active"))
      return json({
        offers: { items: [], nextCursor: null },
        requests: { items: [], nextCursor: null },
        participations: { items: [], nextCursor: null },
      });
    if (url.includes("/api/v1/rides/mine/responses?"))
      return responseStatus === 200
        ? json({ items: [], nextCursor: null })
        : json({ error: { message: "Driver response history unavailable" } }, responseStatus);
    if (matchingRideReads(url)) {
      const count = (calls.get(url) ?? 0) + 1;
      calls.set(url, count);
      if (count === 1) return (await initial.promise).clone();
      if (
        (failNextCollection === "offers" && url.includes("/api/public/v1/rides/offers?")) ||
        (failNextCollection === "requests" && url.includes("/api/public/v1/rides/requests?"))
      ) {
        failNextCollection = null;
        return json({ error: { message: "Scoped Ride read failed" } }, 503);
      }
      if (failNextRead) {
        failNextRead = false;
        return json({ error: { message: "Ride refresh failed" } }, 500);
      }
      if (url.includes("/rides/offers?"))
        return json({ items: [offer("Fresh Airport")], nextCursor: null });
      if (url.includes("/rides/requests?"))
        return json({ items: [rideRequest("Fresh Airport")], nextCursor: null });
      return json(mine("Fresh Airport"));
    }
    if (url.includes("/api/public/v1/auth/session")) return json({ communities: [] });
    throw new Error(`Unexpected request in ${kind}: ${url}`);
  };
  const Component =
    kind === "gateway"
      ? components[0].RideGatewayPage
      : kind === "offers"
        ? components[1].RideOffersPage
        : kind === "requests"
          ? components[2].RideRequestsPage
          : kind === "mine"
            ? components[3].RideMinePage
            : components[4].RideRequestCreatePage;
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(Component as React.ComponentType),
    ),
  );
  return {
    dom,
    view,
    waitFor,
    initial,
    get readCount() {
      return [...calls.values()].reduce((sum, count) => sum + count, 0);
    },
    get aggregateMyRidesCount() {
      return [...calls]
        .filter(([url]) => url.includes("/api/v1/rides/mine?") && !url.includes("selection=active"))
        .reduce((sum, [, count]) => sum + count, 0);
    },
    refresh() {
      dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
    },
    failNextRefresh() {
      failNextRead = true;
    },
    failNextCollectionRead(collection: "offers" | "requests") {
      failNextCollection = collection;
    },
    close() {
      globalThis.fetch = originalFetch;
      cleanup();
      dom.window.close();
    },
  };
}

for (const kind of ["gateway", "offers", "requests", "mine", "request-create"] as const) {
  test(`${kind} exposes a current refresh failure and recovers on retry without stale initial data`, async () => {
    const context = await renderWithDeferredInitial(kind);
    try {
      await context.waitFor(() => assert.ok(context.readCount >= 1));
      context.failNextRefresh();
      context.refresh();
      await context.waitFor(() =>
        assert.ok(context.view.getAllByText(/Ride refresh failed|unavailable/).length),
      );
      context.initial.resolve(
        json(
          kind === "mine"
            ? mine("Obsolete Airport")
            : kind === "requests" || kind === "request-create"
              ? { items: [rideRequest("Obsolete Airport")], nextCursor: null }
              : { items: [offer("Obsolete Airport")], nextCursor: null },
        ),
      );
      context.refresh();
      await context.waitFor(() => assert.ok(context.view.getAllByText(/Fresh Airport/).length));
      assert.equal(context.view.queryByText("Obsolete Airport"), null);
      assert.equal(context.view.queryByText(/Ride refresh failed|unavailable/), null);
    } finally {
      context.close();
    }
  });
}

for (const kind of ["gateway", "offers", "requests", "mine", "request-create"] as const) {
  test(`${kind} resolves initial loading from its current refresh and ignores the obsolete initial response`, async () => {
    const context = await renderWithDeferredInitial(kind);
    try {
      await context.waitFor(() => assert.ok(context.readCount >= (kind === "mine" ? 1 : 1)));
      context.refresh();
      await context.waitFor(() => assert.ok(context.readCount >= (kind === "mine" ? 2 : 2)));
      await context.waitFor(() => assert.ok(context.view.getAllByText(/Fresh Airport/).length));
      context.initial.resolve(
        json(
          kind === "mine"
            ? mine("Obsolete Airport")
            : kind === "requests" || kind === "request-create"
              ? { items: [rideRequest("Obsolete Airport")], nextCursor: null }
              : kind === "gateway"
                ? { items: [offer("Obsolete Airport")], nextCursor: null }
                : { items: [offer("Obsolete Airport")], nextCursor: null },
        ),
      );
      await context.waitFor(() => assert.ok(context.view.getAllByText(/Fresh Airport/).length));
      assert.equal(
        context.view.queryByText(
          /Loading (Ride activity|Ride offers|Ride requests|My Rides|recent Ride requests)/,
        ),
        null,
      );
      assert.equal(context.view.queryByText("Obsolete Airport"), null);
    } finally {
      context.close();
    }
  });
}

test("My Rides keeps existing history visible when driver responses fail on load and refresh", async () => {
  const context = await renderWithDeferredInitial("mine", 503);
  try {
    context.initial.resolve(json(mine("Initial Airport")));
    await context.waitFor(() => assert.ok(context.view.getAllByText("Initial Airport").length));
    // The driver-response failure belongs to its own category and never hides the other history.
    context.view.getByRole("tab", { name: /My Driver Responses/ }).click();
    await context.waitFor(() =>
      assert.ok(context.view.getByText("Driver response history unavailable")),
    );
    context.refresh();
    context.view.getByRole("tab", { name: /My Offers/ }).click();
    await context.waitFor(() => assert.ok(context.view.getAllByText("Fresh Airport").length));
    context.view.getByRole("tab", { name: /My Driver Responses/ }).click();
    await context.waitFor(() =>
      assert.ok(context.view.getByText("Driver response history unavailable")),
    );
    assert.equal(
      Boolean(context.view.queryByText(/My Rides could not be (loaded|refreshed)/)),
      false,
    );
  } finally {
    context.close();
  }
});

test("Ride home preserves the healthy feed and offers a scoped retry for a failed feed", async () => {
  const context = await renderWithDeferredInitial("gateway");
  try {
    context.initial.resolve(
      json({
        items: [{ ...offer("Initial Airport"), ...rideRequest("Initial Airport") }],
        nextCursor: null,
      }),
    );
    await context.waitFor(() =>
      assert.equal(context.view.getAllByText("Initial Airport").length, 2),
    );

    context.failNextCollectionRead("offers");
    context.refresh();
    await context.waitFor(() => assert.ok(context.view.getByText(/Scoped Ride read failed/)));
    await context.waitFor(() => assert.ok(context.view.getByText("Fresh Airport")));
    assert.equal(context.view.getByText("Initial Airport").textContent, "Initial Airport");
    assert.ok(context.view.getByRole("button", { name: "Retry offers" }));

    context.view.getByRole("button", { name: "Retry offers" }).click();
    await context.waitFor(() => assert.equal(context.view.getAllByText("Fresh Airport").length, 2));
    assert.equal(context.view.queryByText(/Scoped Ride read failed/), null);
  } finally {
    context.close();
  }
});

test("My Rides refresh uses one aggregate request for one page of each collection", async () => {
  const context = await renderWithDeferredInitial("mine");
  try {
    context.initial.resolve(json(mine("Initial Airport")));
    await context.waitFor(() => assert.ok(context.view.getAllByText("Initial Airport").length));
    assert.equal(context.aggregateMyRidesCount, 1);

    context.refresh();
    await context.waitFor(() => assert.ok(context.view.getAllByText("Fresh Airport").length));
    assert.equal(context.aggregateMyRidesCount, 2);
  } finally {
    context.close();
  }
});

test("Ride discovery switches live to Arabic without refetching rides or changing scoped links", async () => {
  const context = await renderWithDeferredInitial("gateway");
  const { changeInterfaceLanguage, setInterfaceProduct } = await import("@hooma/ui");
  try {
    context.initial.resolve(
      json({ items: [{ ...offer("La Marsa"), ...rideRequest("La Marsa") }], nextCursor: null }),
    );
    await context.waitFor(() => assert.equal(context.view.getAllByText("La Marsa").length, 2));
    const reads = context.readCount;
    assert.ok(context.view.getByRole("heading", { name: "Share a Ride" }));
    await setInterfaceProduct("ride");
    await changeInterfaceLanguage("ar", { explicit: false });
    await context.waitFor(() =>
      assert.ok(context.view.getByRole("heading", { name: "نمشيوا مع بعضنا" })),
    );
    assert.equal(context.readCount, reads);
    assert.equal(context.view.getAllByText("La Marsa").length, 2);
    assert.ok(context.view.getByText("من Tunis"));
    assert.ok(context.view.getByText("الركوب من: Tunis"));
    assert.equal(context.view.getAllByText("بلاش").length, 2);
    assert.equal(
      context.view.getByRole("link", { name: /Match Day Ride/ }).getAttribute("href"),
      "/rides/request?context=MATCHDAY&shortcut=match-day",
    );
    assert.equal(
      context.view.getByRole("link", { name: "شوف العروض" }).getAttribute("href"),
      "/rides/offers",
    );
  } finally {
    context.close();
    await changeInterfaceLanguage("en", { explicit: false });
    await setInterfaceProduct("home");
  }
});
