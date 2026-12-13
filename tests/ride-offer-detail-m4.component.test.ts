import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import {
  stopDraftsFromStops,
  waypointInputsFromDrafts,
} from "../packages/frontend/src/rides/RideStopsEditor";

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

function offer(id: string, termsVersion = 1) {
  return {
    id,
    status: "OPEN",
    context: "GENERAL",
    destination: { type: "CUSTOM", label: `${id} destination` },
    originAreaLabel: "Tunis",
    departureAt: "2030-01-01T10:00:00.000Z",
    totalSeats: 3,
    availableSeats: 2,
    compensationTerms: { type: "FREE" },
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    vehicleYear: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [
      { sequence: 0, placeId: null, areaLabel: `${id} stop 1`, latitude: null, longitude: null },
      { sequence: 1, placeId: null, areaLabel: `${id} stop 2`, latitude: null, longitude: null },
    ],
    termsVersion,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

function participation(id: string, dropoff: string) {
  return {
    id,
    rideOfferId: id,
    passengerUserId: "account-1",
    seatCount: 1,
    status: "REQUESTED",
    requestedAt: "2026-12-01T10:00:00.000Z",
    respondedAt: null,
    cancelledAt: null,
    cancelReason: null,
    completedAt: null,
    driverConfirmedPickupAt: null,
    passengerConfirmedPickupAt: null,
    agreedTermsVersion: 1,
    dropoff: { label: dropoff, latitude: null, longitude: null },
  };
}

async function setup(initialAccount = "account-1") {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides/offers/offer-a",
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
    HTMLSelectElement: dom.window.HTMLSelectElement,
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
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const { RideOfferDetailPage } =
    await import("../packages/frontend/src/rides/RideOfferDetailPage");
  const originalFetch = globalThis.fetch;
  const posts = new Map<string, { body: string; finish: ReturnType<typeof deferred<Response>> }>();
  let accountId = initialAccount;
  let view: ReturnType<typeof render>;
  const renderPage = (id: string) => {
    const page = React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(
        HoomaIdentityScope,
        { accountId },
        React.createElement(RideOfferDetailPage, { offerId: id }),
      ),
    );
    if (view) view.rerender(page);
    else view = render(page);
    return view;
  };
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname;
    if (path.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    const offerId = path.match(/\/offers\/([^/]+)/)?.[1];
    if (!offerId) throw new Error(`Unexpected request: ${path}`);
    if (path.endsWith("/map-location")) return json(null);
    if (path.endsWith("/manage"))
      return json({ error: { code: "RIDE_OFFER_MANAGE_FORBIDDEN", message: "forbidden" } }, 403);
    if (path.endsWith("/history") || path.endsWith("/participations/me"))
      return json({ error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "missing" } }, 404);
    if (path.endsWith("/origin"))
      return json(
        { error: { code: "RIDE_PRIVATE_LOCATION_FORBIDDEN", message: "forbidden" } },
        403,
      );
    if (path.includes("/participations") && init?.method === "POST") {
      const body = String(init.body ?? "");
      const pending = deferred<Response>();
      posts.set(offerId, { body, finish: pending });
      return pending.promise;
    }
    if (path.startsWith("/api/public/v1/rides/offers/")) return json(offer(offerId));
    throw new Error(`Unexpected request: ${init?.method ?? "GET"} ${path}`);
  };
  renderPage("offer-a");
  return {
    dom,
    view,
    fireEvent,
    waitFor,
    posts,
    switchAccount(value: string) {
      accountId = value;
      renderPage("offer-a");
    },
    openOffer(id: string) {
      renderPage(id);
    },
    close() {
      globalThis.fetch = originalFetch;
      cleanup();
      dom.window.close();
    },
  };
}

test("drop-off selection is Offer-scoped and a delayed previous Offer response cannot replace the current form", async () => {
  const context = await setup();
  try {
    await context.waitFor(() => assert.ok(context.view.getByLabelText("Drop-off")));
    context.fireEvent.change(context.view.getByLabelText("Drop-off"), { target: { value: "1" } });
    context.fireEvent.submit(
      context.view.getByRole("button", { name: "Request participation" }).closest("form")!,
    );
    await context.waitFor(() => assert.ok(context.posts.has("offer-a")));
    const oldRequest = context.posts.get("offer-a")!;
    assert.deepEqual(JSON.parse(oldRequest.body), {
      seatCount: 1,
      termsVersion: 1,
      dropoffSequence: 1,
    });

    context.openOffer("offer-b");
    await context.waitFor(() => assert.ok(context.view.getByLabelText("Drop-off")));
    assert.equal((context.view.getByLabelText("Drop-off") as HTMLSelectElement).value, "");

    oldRequest.finish.resolve(json(participation("offer-a", "offer-a stop 2"), 201));
    await context.waitFor(() =>
      assert.ok(context.view.getByRole("button", { name: "Request participation" })),
    );
    assert.equal(context.view.queryByText("YOUR RIDE REQUEST"), null);
    context.fireEvent.submit(
      context.view.getByRole("button", { name: "Request participation" }).closest("form")!,
    );
    await context.waitFor(() => assert.ok(context.posts.has("offer-b")));
    assert.deepEqual(JSON.parse(context.posts.get("offer-b")!.body), {
      seatCount: 1,
      termsVersion: 1,
    });
  } finally {
    context.close();
  }
});

test("a delayed booking response from the prior account cannot populate the next account's state", async () => {
  const context = await setup();
  try {
    await context.waitFor(() =>
      assert.ok(context.view.getByRole("button", { name: "Request participation" })),
    );
    context.fireEvent.change(context.view.getByLabelText("Drop-off"), { target: { value: "1" } });
    context.fireEvent.submit(
      context.view.getByRole("button", { name: "Request participation" }).closest("form")!,
    );
    await context.waitFor(() => assert.ok(context.posts.has("offer-a")));
    const oldRequest = context.posts.get("offer-a")!;
    assert.deepEqual(JSON.parse(oldRequest.body), {
      seatCount: 1,
      termsVersion: 1,
      dropoffSequence: 1,
    });
    context.switchAccount("account-2");
    await context.waitFor(() =>
      assert.ok(context.view.getByRole("button", { name: "Request participation" })),
    );
    oldRequest.finish.resolve(json(participation("old-account", "Old account stop"), 201));
    await context.waitFor(() => assert.equal(context.view.queryByText("YOUR RIDE REQUEST"), null));
    assert.ok(context.view.getByRole("button", { name: "Request participation" }));
    assert.equal((context.view.getByLabelText("Drop-off") as HTMLSelectElement).value, "");
  } finally {
    context.close();
  }
});

test("editing an unchanged legacy Offer preserves its stored stop sequences", () => {
  const drafts = stopDraftsFromStops([
    { sequence: 3, placeId: null, areaLabel: "First stop", latitude: null, longitude: null },
    { sequence: 9, placeId: null, areaLabel: "Second stop", latitude: null, longitude: null },
  ]);
  assert.deepEqual(
    waypointInputsFromDrafts(drafts).map((waypoint) => waypoint.sequence),
    [3, 9],
  );
});
