import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import {
  resolveRideProductRoute,
  legacyRideHubDestination,
} from "../packages/frontend/src/rides/ride-product-presentation";

test("Ride resolves explicit product and actor without defaulting retired or malformed links", () => {
  assert.deepEqual(resolveRideProductRoute("MATCHDAY_RIDE", null), {
    kind: "chooser",
    product: "MATCHDAY_RIDE",
    actors: ["OFFER", "REQUEST"],
  });
  assert.deepEqual(resolveRideProductRoute("HOOMA_RIDE", "REQUEST"), {
    kind: "actor",
    product: "HOOMA_RIDE",
    actor: "REQUEST",
  });
  assert.equal(resolveRideProductRoute("ON_MY_WAY", "REQUEST").kind, "unknown");
  assert.equal(resolveRideProductRoute("SPLIT_GAS", "REQUEST").kind, "unknown");
  assert.equal(resolveRideProductRoute("REQUEST_RIDE", "OFFER").kind, "unknown");
  assert.equal(resolveRideProductRoute("PICK_ME_UP", "REQUEST").kind, "reserved");
  assert.equal(resolveRideProductRoute("RIDE_SERVICE", null).kind, "reserved");
  assert.equal(resolveRideProductRoute(undefined, null).kind, "unknown");
  assert.equal(legacyRideHubDestination("/rides/matchday", ""), "/rides/product/MATCHDAY_RIDE");
  assert.equal(
    legacyRideHubDestination("/rides", "?context=MATCHDAY"),
    "/rides/product/MATCHDAY_RIDE",
  );
  assert.equal(legacyRideHubDestination("/rides/anywhere", ""), "/rides?retired=anywhere");
  assert.equal(legacyRideHubDestination("/rides/matchday/", ""), "/rides/product/MATCHDAY_RIDE");
  assert.equal(legacyRideHubDestination("/rides/anywhere/", ""), "/rides?retired=anywhere");
  assert.equal(
    legacyRideHubDestination("/rides", "?context=MATCHDAY&context=GENERAL"),
    "/rides?retired=ambiguous",
  );
});

test("Ride hub reads only the selected feed, rejects stale tab results, distinguishes legacy, and retries", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides",
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideGatewayPage } = await import("../packages/frontend/src/rides/RideGatewayPage");
  const originalFetch = globalThis.fetch;
  const calls: string[] = [];
  let failRequest = false;
  const future = new Date(Date.now() + 60_000 * 15).toISOString();
  let finishOffers!: (response: Response) => void;
  const pendingOffers = new Promise<Response>((resolve) => {
    finishOffers = resolve;
  });
  const requestItem = {
    id: "v2-request",
    kind: "V2",
    productId: "REQUEST_RIDE",
    status: "OPEN",
    pickupAreaLabel: "Tunis",
    destination: { type: "CUSTOM", label: "Station" },
    desiredDepartureAt: future,
    expiresAt: future,
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
  };
  const legacyItem = {
    ...requestItem,
    productId: undefined,
    kind: undefined,
    id: "legacy-request",
    context: "GENERAL",
    destination: { type: "CUSTOM", label: "Legacy stop" },
  };
  globalThis.fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    if (!path.includes("/rides/")) return Response.json({ items: [] });
    calls.push(path);
    if (path.endsWith("/offers")) {
      return path.includes("/v2") ? pendingOffers : Response.json({ items: [], nextCursor: null });
    }
    if (path.endsWith("/requests") && path.includes("/v2")) {
      return failRequest
        ? Response.json({ error: { message: "Try again" } }, { status: 503 })
        : Response.json({ items: [requestItem], nextCursor: null });
    }
    return Response.json({ items: [legacyItem], nextCursor: null });
  };
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(MemoryRouter, null, React.createElement(RideGatewayPage, {})),
      ),
    );
    assert.deepEqual(
      Array.from(view.container.querySelectorAll("[data-ride-product]"), (x) =>
        x.getAttribute("data-ride-product"),
      ),
      [
        "MATCHDAY_RIDE",
        "HOOMA_RIDE",
        "ON_MY_WAY",
        "SPLIT_GAS",
        "REQUEST_RIDE",
        "PICK_ME_UP",
        "RIDE_SERVICE",
      ],
    );
    const slots = [...view.container.querySelectorAll("[data-ride-icon-slot]")];
    assert.deepEqual(
      slots.map((slot) => [
        slot.getAttribute("data-ride-icon"),
        slot.getAttribute("data-ride-icon-accent"),
      ]),
      [
        ["goal", "mint"],
        ["mapPinned", "ice-blue"],
        ["navigation", "mint"],
        ["fuel", "champagne-gold"],
        ["hand", "lavender"],
        ["locateFixed", "dusty-rose"],
        ["carFront", "champagne-gold"],
      ],
    );
    for (const slot of slots) {
      assert.equal(slot.getAttribute("aria-hidden"), "true");
      const artwork = slot.querySelectorAll("svg");
      assert.equal(artwork.length, 1);
      const svg = artwork[0]!;
      for (const [key, value] of Object.entries({
        width: "40",
        height: "40",
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "1.8",
        focusable: "false",
      }))
        assert.equal(svg.getAttribute(key), value);
      assert.ok(svg.children.length);
      assert.equal(svg.querySelectorAll("[fill]:not([fill='none'])").length, 0);
    }
    const navigation = slots[2]!.querySelector("svg polygon");
    assert.equal(navigation?.getAttribute("points"), "3 11 22 2 13 21 11 13 3 11");
    assert.equal(view.getAllByRole("link", { name: /My Rides/ }).length, 1);
    assert.equal(
      (view.getByRole("button", { name: /Pick Me Up/ }) as HTMLButtonElement).disabled,
      true,
    );
    assert.equal(
      (view.getByRole("button", { name: /Offer Ride Services/ }) as HTMLButtonElement).disabled,
      true,
    );
    await waitFor(() => assert.equal(calls.length, 2));
    assert(calls.every((path) => path.endsWith("/offers")));
    fireEvent.keyDown(view.getByRole("tab", { name: "Offers" }), { key: "ArrowRight" });
    await waitFor(() => assert.ok(view.getByText("Tunis → Station")));
    assert.ok(view.getByText("Legacy ride"));
    assert.equal(
      view.getByRole("link", { name: /Station/ }).getAttribute("href"),
      "/rides/requests/v2-request?version=v2",
    );
    assert.equal(
      view.getByRole("link", { name: /Legacy stop/ }).getAttribute("href"),
      "/rides/requests/legacy-request",
    );
    assert.equal(
      view.getByRole("link", { name: "View all" }).getAttribute("href"),
      "/rides/requests?view=activity",
    );
    await act(async () => {
      finishOffers(
        Response.json({
          items: [
            {
              ...requestItem,
              id: "stale",
              productId: "ON_MY_WAY",
              originAreaLabel: "Private test",
              departureAt: future,
              availableSeats: 1,
              destination: { type: "CUSTOM", label: "Obsolete offer" },
            },
          ],
          nextCursor: null,
        }),
      );
    });
    assert.equal(view.queryByText(/Obsolete offer/), null);
    failRequest = true;
    fireEvent.click(view.getByRole("button", { name: "Refresh" }));
    await waitFor(() => assert.match(view.getByRole("alert").textContent ?? "", /Try again/));
    failRequest = false;
    fireEvent.click(view.getByRole("button", { name: "Retry" }));
    await waitFor(() => assert.equal(view.queryByRole("alert"), null));
    assert.ok(view.getByText("Tunis → Station"));
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
