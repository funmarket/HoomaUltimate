import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

type Deferred<T> = { readonly promise: Promise<T>; resolve(value: T): void };

function deferred<T>(): Deferred<T> {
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

function request(status: string) {
  return {
    id: "request-1",
    context: "GENERAL",
    status,
    destination: { type: "CUSTOM", label: "Airport" },
    pickupAreaLabel: "La Marsa",
    desiredDepartureAt: "2030-01-01T10:00:00.000Z",
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: "2030-01-02T10:00:00.000Z",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  };
}

async function setup(initialStatus: string) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });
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
  Object.defineProperty(globalThis, "React", {
    value: React,
    configurable: true,
    writable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideRequestDetailPage } =
    await import("../packages/frontend/src/rides/RideRequestDetailPage");
  const oldPublicRead = deferred<Response>();
  const oldOwnerRead = deferred<Response>();
  let publicReads = 0;
  let ownerReads = 0;
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/api/public/v1/page-banners/"))
      return json({ error: { message: "off" } }, 404);
    if (url.endsWith("/api/public/v1/rides/requests/request-1")) {
      publicReads++;
      return publicReads === 1 ? json(request(initialStatus)) : oldPublicRead.promise;
    }
    if (url.endsWith("/api/v1/rides/requests/request-1/manage")) {
      ownerReads++;
      const ownerRequest = {
        ...request(initialStatus),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      };
      return ownerReads === 1 ? json(ownerRequest) : oldOwnerRead.promise;
    }
    if (method === "POST" && url.includes("/api/v1/rides/requests/request-1/")) {
      const mutationStatus = url.endsWith("/match")
        ? "MATCHED"
        : url.endsWith("/complete")
          ? "COMPLETED"
          : "CANCELLED";
      return json({
        ...request(mutationStatus),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      });
    }
    throw new Error(`Unexpected Ride detail request: ${method} ${url}`);
  };
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(RideRequestDetailPage, { requestId: "request-1" }),
    ),
  );
  await waitFor(() => assert.ok(view.getByText(`RIDE REQUEST · ${initialStatus}`)));
  return {
    dom,
    view,
    fireEvent,
    waitFor,
    oldPublicRead,
    oldOwnerRead,
    get readCounts() {
      return { publicReads, ownerReads };
    },
    close() {
      globalThis.fetch = originalFetch;
      cleanup();
      dom.window.close();
    },
  };
}

for (const [initialStatus, action, finalStatus] of [
  ["OPEN", "Mark matched", "MATCHED"],
  ["OPEN", "Mark fulfilled", "COMPLETED"],
  ["OPEN", "Cancel request", "CANCELLED"],
  ["MATCHED", "Mark fulfilled", "COMPLETED"],
  ["MATCHED", "Cancel request", "CANCELLED"],
] as const) {
  test(`Ride Request ${initialStatus} lifecycle mutation cannot be overwritten by an older read`, async () => {
    const context = await setup(initialStatus);
    try {
      context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
      await context.waitFor(() =>
        assert.equal(context.view.getByRole("heading", { level: 1 }).textContent, "Airport"),
      );
      await context.waitFor(() => assert.ok(context.view.getByRole("button", { name: action })));
      await context.waitFor(() =>
        assert.deepEqual(context.readCounts, { publicReads: 2, ownerReads: 2 }),
      );
      assert.ok(context.view.getByText(`RIDE REQUEST · ${initialStatus}`));
      assert.equal(context.view.queryByText("Loading Ride request…"), null);
      context.fireEvent.click(context.view.getByRole("button", { name: action }));
      await context.waitFor(() =>
        assert.ok(context.view.getByText(`RIDE REQUEST · ${finalStatus}`)),
      );
      context.oldPublicRead.resolve(json(request(initialStatus)));
      context.oldOwnerRead.resolve(
        json({
          ...request(initialStatus),
          requesterUserId: "owner-1",
          audience: { scope: "GLOBAL" },
          pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
        }),
      );
      await context.waitFor(() =>
        assert.ok(context.view.getByText(`RIDE REQUEST · ${finalStatus}`)),
      );
      assert.equal(context.view.queryByRole("button", { name: action }), null);
      assert.equal(
        context.view.getByText(/^Private pickup:/).textContent,
        "Private pickup: Private pickup",
      );
    } finally {
      context.close();
    }
  });
}
