import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { RideDriverCard } from "@hooma/contracts/rides";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function json(value: unknown, status = 200): Response {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function card(name: string, plate: string): RideDriverCard {
  return {
    driver: { displayName: name, username: "fixture-driver" },
    registrationComplete: true,
    displayPolicyAccepted: true,
    vehicle: { source: "REGISTERED", make: "Fixture", model: "Vehicle", year: 2020, color: "blue" },
    registrationPlate: plate,
    displayPhotos: [{ slot: "FRONT", url: "/fixture-approved-photo" }],
    canWhistle: false,
    statistics: {
      completedRides: 2,
      confirmedReturningPassengers: 1,
      completionRate: null,
      safetyConfirmedRides: null,
    },
    hasReported: false,
    canReport: true,
  };
}

const successMessage = "Your report was sent privately to HOOMA App Admin for review.";

async function setup() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides/requests/request-1",
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    Event: dom.window.Event,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  Object.defineProperty(dom.window.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const { RideDriverCardButton } =
    await import("../packages/frontend/src/rides/RideDriverCardButton");
  // Keep transport identity stable: the application transport is not keyed by account.
  const transport = { baseUrl: "http://api.test" };
  function element(accountId: string | null, responseId = "response-1") {
    return React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(HoomaIdentityScope, {
        accountId,
        children: React.createElement(RideDriverCardButton, {
          context: { kind: "REQUEST_RESPONSE", responseId },
        }),
      }),
    );
  }
  async function mineElement(accountId: string) {
    const { RideMinePage } = await import("../packages/frontend/src/rides/RideMinePage");
    return React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(HoomaIdentityScope, {
        accountId,
        children: React.createElement(RideMinePage),
      }),
    );
  }
  const originalFetch = globalThis.fetch;
  function close() {
    testing.cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
  return { ...testing, element, mineElement, dom, close };
}

function isBannerRequest(url: string) {
  return url.includes("/api/public/v1/page-banners/") || url.includes("/api/public/v1/banners/");
}

function isCardRequest(url: string, responseId: string) {
  return url.endsWith(`/api/v1/rides/driver-card/REQUEST_RESPONSE/${responseId}`);
}

test("account change closes the same private Driver Card and discards a delayed successful read", async () => {
  const t = await setup();
  const obsolete = deferred<Response>();
  let account = "account-a";
  let reads = 0;
  let obsoleteSignal: AbortSignal | null | undefined;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (isBannerRequest(url)) return json({}, 404);
    assert.ok(isCardRequest(url, "response-1"));
    reads++;
    if (account === "account-b")
      return json(
        { error: { code: "RIDE_DRIVER_CARD_NOT_FOUND", message: "Not authorized" } },
        404,
      );
    if (reads === 1) return json(card("Driver A", "A-PRIVATE"));
    obsoleteSignal = init?.signal;
    return obsolete.promise; // Deliberately ignore abort to exercise stale-success handling.
  };
  try {
    const view = t.render(t.element(account));
    t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
    await view.findByText("Driver A");
    assert.ok(view.getByText("Plate · A-PRIVATE"));
    assert.ok(view.getByAltText("front approved display"));
    t.fireEvent.click(view.getByRole("button", { name: "Close Driver Card" }));
    t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
    await t.waitFor(() => assert.equal(reads, 2));
    account = "account-b";
    view.rerender(t.element(account));
    assert.equal(view.queryByRole("dialog"), null);
    assert.equal(view.queryByText("Plate · A-PRIVATE"), null);
    assert.ok(obsoleteSignal?.aborted);
    t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
    await view.findByText("Not authorized");
    await t.act(async () => {
      obsolete.resolve(json(card("Obsolete Driver A", "A-STALE")));
      await obsolete.promise;
    });
    assert.equal(view.queryByText("Obsolete Driver A"), null);
    assert.equal(view.queryByText("Plate · A-STALE"), null);
    assert.equal(view.queryByAltText("front approved display"), null);
    assert.ok(view.getByText("Not authorized"));
  } finally {
    t.close();
  }
});

test("an aborted read cannot replace a fresh card when the same context is reopened", async () => {
  const t = await setup();
  const obsolete = deferred<Response>();
  let reads = 0;
  let obsoleteSignal: AbortSignal | null | undefined;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (isBannerRequest(url)) return json({}, 404);
    assert.ok(isCardRequest(url, "response-1"));
    if (++reads === 1) {
      obsoleteSignal = init?.signal;
      return obsolete.promise;
    }
    return json(card("Current Driver", "CURRENT-PLATE"));
  };
  try {
    const view = t.render(t.element("account-a"));
    t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
    await t.waitFor(() => assert.equal(reads, 1));
    t.fireEvent.click(view.getByRole("button", { name: "Close Driver Card" }));
    assert.ok(obsoleteSignal?.aborted);
    t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
    await view.findByText("Current Driver");
    await t.act(async () => {
      obsolete.resolve(json(card("Obsolete Driver", "OLD-PLATE")));
      await obsolete.promise;
    });
    assert.ok(view.getByText("Plate · CURRENT-PLATE"));
    assert.equal(view.queryByText("Obsolete Driver"), null);
    assert.equal(view.queryByText("Plate · OLD-PLATE"), null);
  } finally {
    t.close();
  }
});

for (const scenario of [
  { label: "account and commitment", nextAccount: "account-b" },
  { label: "commitment only", nextAccount: "account-a" },
]) {
  test(`changing ${scenario.label} discards a pending report and preserves current reporting`, async () => {
    const t = await setup();
    const obsoleteReport = deferred<Response>();
    let obsoleteSignal: AbortSignal | null | undefined;
    const submitted: unknown[] = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      if (isBannerRequest(url)) return json({}, 404);
      if (isCardRequest(url, "response-1")) return json(card("Driver A", "A-PRIVATE"));
      if (isCardRequest(url, "response-2")) return json(card("Driver B", "B-PRIVATE"));
      assert.equal(init?.method, "POST");
      assert.equal(typeof init?.body, "string");
      submitted.push(JSON.parse(init!.body as string));
      if (url.endsWith("/driver-card/REQUEST_RESPONSE/response-1/reports")) {
        obsoleteSignal = init?.signal;
        return obsoleteReport.promise;
      }
      assert.ok(url.endsWith("/driver-card/REQUEST_RESPONSE/response-2/reports"));
      return json({ status: "SUBMITTED" }, 201);
    };
    try {
      const view = t.render(t.element("account-a"));
      t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
      await view.findByText("Driver A");
      t.fireEvent.click(view.getByRole("button", { name: "Report driver" }));
      t.fireEvent.change(view.getByLabelText("Reason"), { target: { value: "HARASSMENT" } });
      t.fireEvent.change(view.getByLabelText("What happened?"), {
        target: { value: "Private report belonging to A" },
      });
      t.fireEvent.click(view.getByRole("button", { name: "Send private report" }));
      await t.waitFor(() => assert.equal(submitted.length, 1));
      view.rerender(t.element(scenario.nextAccount, "response-2"));
      assert.equal(view.queryByRole("dialog"), null);
      assert.ok(obsoleteSignal?.aborted);
      t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
      await view.findByText("Driver B");
      assert.equal(view.queryByText("Driver A"), null);
      assert.equal(view.queryByText("Plate · A-PRIVATE"), null);
      await t.act(async () => {
        obsoleteReport.resolve(json({ status: "SUBMITTED" }, 201));
        await obsoleteReport.promise;
      });
      assert.equal(view.queryByText(successMessage), null);
      t.fireEvent.click(view.getByRole("button", { name: "Report driver" }));
      assert.equal((view.getByLabelText("What happened?") as HTMLTextAreaElement).value, "");
      assert.equal((view.getByLabelText("Reason") as HTMLSelectElement).value, "DANGEROUS_DRIVING");
      t.fireEvent.change(view.getByLabelText("What happened?"), {
        target: { value: "Current commitment report" },
      });
      t.fireEvent.click(view.getByRole("button", { name: "Send private report" }));
      await view.findByText(successMessage);
      assert.deepEqual(submitted, [
        { category: "HARASSMENT", description: "Private report belonging to A" },
        { category: "DANGEROUS_DRIVING", description: "Current commitment report" },
      ]);
      assert.equal(view.queryByRole("button", { name: "Report driver" }), null);
      assert.ok(view.getByText("Plate · B-PRIVATE"));
    } finally {
      t.close();
    }
  });
}

test("My Rides discards the previous card when a refreshed seat has a new commitment", async () => {
  const t = await setup();
  let rebooked = false;
  const originalAt = "2026-12-01T10:00:00.000Z";
  const rebookedAt = "2026-12-01T10:02:00.000Z";
  const emptyMine = {
    offers: { items: [], nextCursor: null },
    requests: { items: [], nextCursor: null },
    participations: { items: [], nextCursor: null },
  };
  const mine = () => ({
    ...emptyMine,
    participations: {
      items: [
        {
          id: "seat-1",
          rideOfferId: "offer-1",
          passengerUserId: "account-a",
          seatCount: 1,
          status: "ACCEPTED",
          requestedAt: rebooked ? rebookedAt : originalAt,
          respondedAt: rebooked ? rebookedAt : originalAt,
          cancelledAt: null,
          cancelReason: null,
          completedAt: null,
          driverConfirmedPickupAt: null,
          passengerConfirmedPickupAt: null,
          dropoff: null,
          offer: {
            id: "offer-1",
            status: "OPEN",
            context: "GENERAL",
            destination: { type: "CUSTOM", label: rebooked ? "Rebooked trip" : "First trip" },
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
            createdAt: originalAt,
            updatedAt: originalAt,
          },
        },
      ],
      nextCursor: null,
    },
  });
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (isBannerRequest(url)) return json({}, 404);
    if (url.includes("/api/v1/rides/mine/responses?")) return json({ items: [], nextCursor: null });
    if (url.includes("/api/v1/rides/mine?"))
      return json(url.includes("selection=active") ? emptyMine : mine());
    assert.ok(url.endsWith("/api/v1/rides/driver-card/OFFER_PARTICIPATION/seat-1"));
    return json({
      ...card("Driver A", rebooked ? "NEW-PLATE" : "OLD-PLATE"),
      canReport: false,
    });
  };
  try {
    const view = t.render(await t.mineElement("account-a"));
    t.fireEvent.click(await view.findByRole("tab", { name: /My Trips/ }));
    await view.findByText("First trip");
    t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
    await view.findByText("Plate · OLD-PLATE");
    rebooked = true;
    t.dom.window.document.dispatchEvent(new t.dom.window.Event("visibilitychange"));
    await view.findByText("Rebooked trip");
    assert.equal(view.queryByRole("dialog"), null);
    assert.equal(view.queryByText("Plate · OLD-PLATE"), null);
    t.fireEvent.click(view.getByRole("button", { name: "Driver Card" }));
    await view.findByText("Plate · NEW-PLATE");
  } finally {
    t.close();
  }
});

test("App Admin report data is discarded on account change, sign-out and denied access", async () => {
  const t = await setup();
  const React = await import("react");
  const { HoomaFrontendProvider, HoomaIdentityScope } = await import("@hooma/frontend/shell");
  const { RideDriverSafetyWorkspace } =
    await import("../apps/web/src/admin/RideDriverSafetyWorkspace");
  const latePage = deferred<Response>();
  const transport = { baseUrl: "http://api.test" };
  const element = (accountId: string | null) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(HoomaIdentityScope, {
        accountId,
        children: React.createElement(RideDriverSafetyWorkspace),
      }),
    );
  const report = (id: string, description: string) => ({
    id,
    category: "OTHER",
    description,
    createdAt: "2026-12-01T10:00:00.000Z",
    context: { type: "REQUEST_RESPONSE", id, rideLabel: "Fixture Ride" },
    reporter: { displayName: "Fixture passenger", username: "fixture-passenger" },
    driver: { displayName: "Fixture driver", username: "fixture-driver" },
  });
  let account = "admin-a";
  let latePageRequested = false;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/display-review")) return json({ items: [], nextCursor: null });
    if (url.pathname.endsWith("/reports/b/review")) return json({}, 403);
    assert.ok(url.pathname.endsWith("/driver-card/reports"));
    if (url.searchParams.get("cursor") === "more") {
      latePageRequested = true;
      return latePage.promise;
    }
    if (account === "admin-a")
      return json({ items: [report("a", "Private description A")], nextCursor: "more" });
    return json({ items: [report("b", "Private description B")], nextCursor: null });
  };
  try {
    const view = t.render(element(account));
    await view.findByText("Private description A");
    t.fireEvent.click(view.getByRole("button", { name: "Show more reports" }));
    await t.waitFor(() => assert.equal(latePageRequested, true));
    account = "admin-b";
    view.rerender(element(account));
    assert.equal(view.queryByText("Private description A"), null);
    await view.findByText("Private description B");
    await t.act(async () => {
      latePage.resolve(
        json({ items: [report("a-late", "Late private description A")], nextCursor: null }),
      );
      await latePage.promise;
    });
    assert.equal(view.queryByText("Late private description A"), null);
    t.fireEvent.click(view.getByRole("button", { name: "Mark reviewed" }));
    await view.findByText("App Admin access is required to review Ride safety.");
    assert.equal(view.queryByText("Private description B"), null);
    t.fireEvent.click(view.getByRole("button", { name: "Retry" }));
    await view.findByText("Private description B");
    view.rerender(element(null));
    assert.equal(view.queryByText("Private description B"), null);
  } finally {
    t.close();
  }
});
