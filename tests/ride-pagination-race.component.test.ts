import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function offer(id: string, label: string) {
  return {
    id,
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

function request(id: string, label: string) {
  return {
    id,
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

function minePayload(collection: "offers" | "requests" | "participations", page: number) {
  const pageOne = page === 1;
  const offerItem = offer(
    pageOne ? "offer-one" : "offer-two",
    pageOne ? "First offer" : "Second offer",
  );
  const requestItem = request(
    pageOne ? "request-one" : "request-two",
    pageOne ? "First request" : "Second request",
  );
  const passengerParticipation = {
    id: pageOne ? "trip-one" : "trip-two",
    rideOfferId: pageOne ? "trip-offer-one" : "trip-offer-two",
    passengerUserId: "passenger-1",
    seatCount: 1,
    status: "ACCEPTED",
    requestedAt: "2026-12-01T10:00:00.000Z",
    respondedAt: "2026-12-01T10:01:00.000Z",
    cancelledAt: null,
    completedAt: null,
    offer: offer(
      pageOne ? "trip-offer-one" : "trip-offer-two",
      pageOne ? "First trip" : "Second trip",
    ),
  };
  const list = (key: typeof collection, item: unknown) => ({
    items: collection === key ? [item] : [],
    nextCursor: collection === key && pageOne ? `${key}-next` : null,
  });
  return {
    offers: list("offers", { ...offerItem, participationCount: 0 }),
    requests: list("requests", {
      ...requestItem,
      requesterUserId: "owner-1",
      audience: { scope: "GLOBAL" },
      pickupLocation: null,
    }),
    participations: list("participations", passengerParticipation),
  };
}

function mineFirstPagePayload() {
  return {
    offers: {
      items: [{ ...offer("offer-one", "First offer"), participationCount: 0 }],
      nextCursor: "offers-next",
    },
    requests: {
      items: [
        {
          ...request("request-one", "First request"),
          requesterUserId: "owner-1",
          audience: { scope: "GLOBAL" },
          pickupLocation: null,
        },
      ],
      nextCursor: "requests-next",
    },
    participations: {
      items: [
        {
          id: "trip-one",
          rideOfferId: "trip-offer-one",
          passengerUserId: "passenger-1",
          seatCount: 1,
          status: "ACCEPTED",
          requestedAt: "2026-12-01T10:00:00.000Z",
          respondedAt: "2026-12-01T10:01:00.000Z",
          cancelledAt: null,
          completedAt: null,
          offer: offer("trip-offer-one", "First trip"),
        },
      ],
      nextCursor: "participations-next",
    },
  };
}

async function mount(
  kind: "offers" | "requests" | "mine",
  mineCollection?: "offers" | "requests" | "participations" | "responses",
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    FormData: dom.window.FormData,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  Object.defineProperty(dom.window.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const Page =
    kind === "offers"
      ? (await import("../packages/frontend/src/rides/RideOffersPage")).RideOffersPage
      : kind === "requests"
        ? (await import("../packages/frontend/src/rides/RideRequestsPage")).RideRequestsPage
        : (await import("../packages/frontend/src/rides/RideMinePage")).RideMinePage;
  const pagePending = deferred<Response>();
  let pagePendingUsed = false;
  let cursorCalls = 0;
  let failNextRefreshCursor = false;
  const pageReadCalls = new Map<string, number>();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/api/public/v1/banners/")) return json({ error: { message: "off" } }, 404);
    if (kind === "offers" && url.includes("/api/public/v1/rides/offers?")) {
      const cursor = new URL(url).searchParams.get("cursor");
      if (cursor) {
        cursorCalls++;
        if (cursorCalls === 1) return pagePending.promise;
        if (failNextRefreshCursor) {
          failNextRefreshCursor = false;
          return json({ error: { message: "refresh page failed" } }, 500);
        }
        return json({ items: [offer("offer-two", "Second offer")], nextCursor: null });
      }
      const calls = (pageReadCalls.get(url) ?? 0) + 1;
      pageReadCalls.set(url, calls);
      return json({ items: [offer("offer-one", "First offer")], nextCursor: "cursor-2" });
    }
    if (kind === "requests" && url.includes("/api/public/v1/rides/requests?")) {
      const cursor = new URL(url).searchParams.get("cursor");
      if (cursor) {
        cursorCalls++;
        if (cursorCalls === 1) return pagePending.promise;
        if (failNextRefreshCursor) {
          failNextRefreshCursor = false;
          return json({ error: { message: "refresh page failed" } }, 500);
        }
        return json({ items: [request("request-two", "Second request")], nextCursor: null });
      }
      return json({ items: [request("request-one", "First request")], nextCursor: "cursor-2" });
    }
    // The Active Ride entry point reads the same endpoints with selection=active; none are live here.
    if (kind === "mine" && url.includes("selection=active"))
      return url.includes("/mine/responses?")
        ? json({ items: [], nextCursor: null })
        : json({
            offers: { items: [], nextCursor: null },
            requests: { items: [], nextCursor: null },
            participations: { items: [], nextCursor: null },
          });
    if (kind === "mine" && url.includes("/api/v1/rides/mine/responses?")) {
      if (mineCollection !== "responses") return json({ items: [], nextCursor: null });
      const cursor = new URL(url).searchParams.get("responseCursor");
      if (cursor && ++cursorCalls === 1) return pagePending.promise;
      const id = cursor ? "response-two" : "response-one";
      return json({
        items: [
          {
            id,
            rideRequestId: id,
            status: "OFFERED",
            createdAt: "2026-12-01T10:00:00.000Z",
            respondedAt: null,
            request: request(id, cursor ? "Second response" : "First response"),
          },
        ],
        nextCursor: cursor ? null : "responses-next",
      });
    }
    if (kind === "mine" && url.includes("/api/v1/rides/mine?")) {
      const params = new URL(url).searchParams;
      const collection = params.has("offerCursor")
        ? "offers"
        : params.has("requestCursor")
          ? "requests"
          : params.has("participationCursor")
            ? "participations"
            : null;
      if (collection) {
        cursorCalls++;
        if (!pagePendingUsed) {
          pagePendingUsed = true;
          return pagePending.promise;
        }
        if (failNextRefreshCursor) {
          failNextRefreshCursor = false;
          return json({ error: { message: "refresh page failed" } }, 500);
        }
        return json(minePayload(collection, 2));
      }
      return json(mineFirstPagePayload());
    }
    throw new Error(`Unexpected pagination request: ${url}`);
  };
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(Page),
    ),
  );
  const moreLabel =
    kind === "mine"
      ? "Load more Ride history"
      : kind === "offers"
        ? "Load more offers"
        : "Load more requests";
  if (kind === "mine") {
    // Only the selected category renders its records and its own pagination control.
    const tabTitle =
      mineCollection === "offers"
        ? "My Offers"
        : mineCollection === "requests"
          ? "My Requests"
          : mineCollection === "responses"
            ? "My Driver Responses"
            : "My Trips";
    fireEvent.click(await view.findByRole("tab", { name: new RegExp(tabTitle) }));
    await waitFor(() => assert.equal(view.getAllByRole("button", { name: moreLabel }).length, 1));
    fireEvent.click(view.getByRole("button", { name: moreLabel }));
  } else {
    await waitFor(() => assert.ok(view.getByRole("button", { name: moreLabel })));
    fireEvent.click(view.getByRole("button", { name: moreLabel }));
  }
  await waitFor(() => assert.equal(cursorCalls, 1));
  return {
    dom,
    view,
    fireEvent,
    waitFor,
    pagePending,
    failNextRefresh() {
      failNextRefreshCursor = true;
    },
    refresh() {
      dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
    },
    close() {
      globalThis.fetch = originalFetch;
      cleanup();
      dom.window.close();
    },
  };
}

for (const kind of ["offers", "requests"] as const) {
  for (const succeeds of [true, false]) {
    test(`${kind} pagination depth stays aligned when refresh overlaps a ${succeeds ? "successful" : "failed"} page`, async () => {
      const context = await mount(kind);
      try {
        context.refresh();
        if (succeeds)
          context.pagePending.resolve(
            json({
              items: [
                kind === "offers"
                  ? offer("offer-two", "Second offer")
                  : request("request-two", "Second request"),
              ],
              nextCursor: null,
            }),
          );
        else context.pagePending.resolve(json({ error: { message: "page failed" } }, 500));
        await context.waitFor(() =>
          assert.ok(
            context.view.getAllByText(kind === "offers" ? "Second offer" : "Second request").length,
          ),
        );
        assert.equal(
          context.view.queryByRole("button", {
            name: kind === "offers" ? "Load more offers" : "Load more requests",
          }),
          null,
        );
      } finally {
        context.close();
      }
    });
  }

  test(`${kind} refresh failure preserves loaded state and permits pagination retry`, async () => {
    const context = await mount(kind);
    const moreLabel = kind === "offers" ? "Load more offers" : "Load more requests";
    const firstLabel = kind === "offers" ? "First offer" : "First request";
    const secondLabel = kind === "offers" ? "Second offer" : "Second request";
    const refreshError = "refresh page failed";
    try {
      context.failNextRefresh();
      context.refresh();
      await context.waitFor(() => assert.ok(context.view.getByText(refreshError)));
      context.pagePending.resolve(json({ error: { message: "obsolete page failed" } }, 500));
      await context.waitFor(() => assert.ok(context.view.getByText(firstLabel)));
      assert.ok(context.view.getByText(refreshError));
      assert.ok(context.view.getByRole("button", { name: moreLabel }));

      context.fireEvent.click(context.view.getByRole("button", { name: moreLabel }));
      await context.waitFor(() => assert.ok(context.view.getByText(secondLabel)));
      assert.equal(context.view.queryByRole("button", { name: moreLabel }), null);
    } finally {
      context.close();
    }
  });
}

for (const collection of ["offers", "requests", "participations"] as const) {
  for (const succeeds of [true, false]) {
    test(`My Rides ${collection} pagination remains independent when refresh overlaps a ${succeeds ? "successful" : "failed"} page`, async () => {
      const context = await mount("mine", collection);
      try {
        context.refresh();
        if (succeeds) context.pagePending.resolve(json(minePayload(collection, 2)));
        else context.pagePending.resolve(json({ error: { message: "page failed" } }, 500));
        const label =
          collection === "offers"
            ? "Second offer"
            : collection === "requests"
              ? "Second request"
              : "Second trip";
        await context.waitFor(() => assert.ok(context.view.getByText(label)));
        const otherCollections = ["offers", "requests", "participations"].filter(
          (item) => item !== collection,
        );
        for (const other of otherCollections) {
          const tabTitle =
            other === "offers" ? "My Offers" : other === "requests" ? "My Requests" : "My Trips";
          // Switching category keeps that collection's loaded pages and its cursor.
          context.fireEvent.click(context.view.getByRole("tab", { name: new RegExp(tabTitle) }));
          assert.ok(
            context.view.getByRole("button", { name: "Load more Ride history" }),
            `${other} continuation remains available`,
          );
        }
      } finally {
        context.close();
      }
    });
  }

  test(`My Rides ${collection} preserves its cursor after refresh and obsolete-page failure`, async () => {
    const context = await mount("mine", collection);
    const label =
      collection === "offers"
        ? "Second offer"
        : collection === "requests"
          ? "Second request"
          : "Second trip";
    try {
      context.failNextRefresh();
      context.refresh();
      await context.waitFor(() => assert.ok(context.view.getByText("refresh page failed")));
      context.pagePending.resolve(json({ error: { message: "obsolete page failed" } }, 500));
      for (const title of ["My Offers", "My Requests", "My Trips"])
        assert.ok(context.view.getByRole("tab", { name: new RegExp(title) }));

      const retry = context.view.getByRole("button", { name: "Load more Ride history" });
      context.fireEvent.click(retry);
      await context.waitFor(() => assert.ok(context.view.getByText(label)));
    } finally {
      context.close();
    }
  });
}

test("My Rides refresh retains the requested response page when it overlaps Load more", async () => {
  const context = await mount("mine", "responses");
  try {
    // The selected category is "My Driver Responses" (mount selects it); refresh keeps its depth.
    context.refresh();
    context.pagePending.resolve(json({ error: { message: "obsolete page failed" } }, 500));
    await context.waitFor(() => assert.ok(context.view.getByText("Second response")));
    assert.ok(context.view.getByText("First response"));
    context.fireEvent.click(context.view.getByRole("tab", { name: /My Offers/ }));
    assert.ok(context.view.getByText("First offer"));
    assert.equal(Boolean(context.view.queryByText("obsolete page failed")), false);
  } finally {
    context.close();
  }
});
