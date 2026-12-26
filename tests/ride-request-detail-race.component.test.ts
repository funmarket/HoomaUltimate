import assert from "node:assert/strict";
import test from "node:test";
import { statusLabel } from "../packages/frontend/src/rides/mine/ride-mine-model";
import { JSDOM } from "jsdom";

type Deferred<T> = {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
};

function deferred<T>(): Deferred<T> {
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

function failure(status: number, code: string): Response {
  return json({ error: { code, message: code } }, status);
}

function request(status: string, id = "request-1") {
  return {
    id,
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

async function setup(
  initialStatus: string,
  options: {
    readonly initialAccountId?: string;
    readonly communityId?: string;
    readonly initialPublic?: Response | ((requestId: string, communityId: string) => Response);
    readonly initialCommunity?: Response | ((requestId: string, communityId: string) => Response);
    readonly initialOwner?: Response | ((requestId: string, communityId: string) => Response);
    readonly refreshPublic?:
      | Response
      | Promise<Response>
      | ((readNumber: number, requestId: string) => Response | Promise<Response>);
    readonly refreshOwner?:
      | Response
      | Promise<Response>
      | ((readNumber: number, requestId: string) => Response | Promise<Response>);
    readonly mutation?: Response | Promise<Response>;
    readonly ownResponse?: Response;
    /** The read for the one driver a trip was asked from; everyone else is told there is nothing. */
    readonly invitation?: Response;
    /** The Request never renders (a closed or failed read), so there is no header to wait for. */
    readonly noInitialRequest?: boolean;
  } = {},
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: `http://localhost/rides/requests/request-1${options.communityId ? `?community=${encodeURIComponent(options.communityId)}` : ""}`,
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
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { BrowserRouter, Route, Routes, useParams } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const { RideRequestDetailPage } =
    await import("../packages/frontend/src/rides/RideRequestDetailPage");
  const oldPublicRead = deferred<Response>();
  const oldOwnerRead = deferred<Response>();
  let publicReads = 0;
  let ownerReads = 0;
  const publicReadsByRequest = new Map<string, number>();
  const ownerReadsByRequest = new Map<string, number>();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    const requestId = url.match(/\/requests\/([^/?]+)(?:\/[^/?]+)?(?:\?|$)/)?.[1];
    const community = new URLSearchParams(dom.window.location.search).get("community") ?? "public";
    const accessKey = `${community}:${requestId}`;
    if (url.includes("/api/public/v1/page-banners/"))
      return json({ error: { message: "off" } }, 404);
    if (url.endsWith("/responses/me"))
      return options.ownResponse ?? json({ response: null, canRespond: false });
    if (url.endsWith("/invitation"))
      return options.invitation ?? failure(404, "RIDE_REQUEST_NOT_FOUND");
    if (requestId && method === "GET" && !url.endsWith("/manage")) {
      const expectedPath =
        community === "public"
          ? `/api/public/v1/rides/requests/${requestId}`
          : `/api/v1/rides/communities/${encodeURIComponent(community)}/requests/${requestId}`;
      assert.equal(new URL(url).pathname, expectedPath);
      publicReads++;
      const requestRead = (publicReadsByRequest.get(accessKey) ?? 0) + 1;
      publicReadsByRequest.set(accessKey, requestRead);
      if (requestRead !== 1)
        return typeof options.refreshPublic === "function"
          ? options.refreshPublic(requestRead, requestId)
          : (options.refreshPublic ?? oldPublicRead.promise);
      const initialDetail =
        community !== "public"
          ? (options.initialCommunity ?? options.initialPublic)
          : options.initialPublic;
      return typeof initialDetail === "function"
        ? initialDetail(requestId, community)
        : (initialDetail ?? json(request(initialStatus, requestId)));
    }
    if (requestId && url.endsWith("/manage")) {
      ownerReads++;
      const requestRead = (ownerReadsByRequest.get(accessKey) ?? 0) + 1;
      ownerReadsByRequest.set(accessKey, requestRead);
      const ownerRequest = {
        ...request(initialStatus, requestId),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      };
      return requestRead === 1
        ? typeof options.initialOwner === "function"
          ? options.initialOwner(requestId, community)
          : (options.initialOwner ?? json(ownerRequest))
        : typeof options.refreshOwner === "function"
          ? options.refreshOwner(requestRead, requestId)
          : (options.refreshOwner ?? oldOwnerRead.promise);
    }
    if (method === "POST" && requestId) {
      if (options.mutation) return options.mutation;
      const mutationStatus = url.endsWith("/match")
        ? "MATCHED"
        : url.endsWith("/complete")
          ? "COMPLETED"
          : "CANCELLED";
      return json({
        ...request(mutationStatus, requestId),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      });
    }
    throw new Error(`Unexpected Ride detail request: ${method} ${url}`);
  };
  const transport = { baseUrl: "http://api.test" };
  function DetailRoute() {
    const { requestId } = useParams();
    assert.ok(requestId);
    return React.createElement(RideRequestDetailPage, { requestId });
  }
  const accountView = (accountId: string | null | undefined) => {
    const page = React.createElement(
      BrowserRouter,
      null,
      React.createElement(
        Routes,
        null,
        React.createElement(Route, {
          path: "/rides/requests/:requestId",
          element: React.createElement(DetailRoute),
        }),
      ),
    );
    return React.createElement(
      HoomaFrontendProvider,
      { transport },
      accountId === undefined
        ? page
        : React.createElement(HoomaIdentityScope, { accountId, children: page }),
    );
  };
  const view = render(accountView(options.initialAccountId));
  if (!options.noInitialRequest)
    await waitFor(() => assert.ok(view.getByText(statusLabel(initialStatus))));
  return {
    dom,
    view,
    act,
    fireEvent,
    waitFor,
    oldPublicRead,
    oldOwnerRead,
    switchAccount(accountId: string | null) {
      view.rerender(accountView(accountId));
    },
    rerender(requestId: string) {
      act(() => {
        dom.window.history.pushState(
          null,
          "",
          `/rides/requests/${requestId}${dom.window.location.search}`,
        );
        dom.window.dispatchEvent(new dom.window.PopStateEvent("popstate"));
      });
    },
    rerenderCommunity(communityId: string) {
      act(() => {
        dom.window.history.pushState(null, "", `?community=${encodeURIComponent(communityId)}`);
        dom.window.dispatchEvent(new dom.window.PopStateEvent("popstate"));
      });
    },
    get readCounts() {
      return { publicReads, ownerReads };
    },
    async refresh() {
      const expected = { publicReads: publicReads + 1, ownerReads: ownerReads + 1 };
      dom.window.document.dispatchEvent(new dom.window.Event("visibilitychange"));
      await waitFor(() => assert.deepEqual({ publicReads, ownerReads }, expected));
      await waitFor(() => assert.equal(view.queryByText("Loading Ride request…"), null));
    },
    close() {
      globalThis.fetch = originalFetch;
      cleanup();
      dom.window.close();
    },
  };
}

test("the same Request discards the previous account's private projection and pending read", async () => {
  const oldPublic = deferred<Response>();
  const oldOwner = deferred<Response>();
  const newPublic = deferred<Response>();
  const newOwner = deferred<Response>();
  const context = await setup("OPEN", {
    initialAccountId: "account-a",
    refreshPublic: (count) => (count === 2 ? oldPublic.promise : newPublic.promise),
    refreshOwner: (count) => (count === 2 ? oldOwner.promise : newOwner.promise),
  });
  try {
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
    context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
    await context.waitFor(() =>
      assert.deepEqual(context.readCounts, { publicReads: 2, ownerReads: 2 }),
    );
    // Keep the Request ID and transport stable; change only the canonical account scope.
    context.switchAccount("account-b");
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
    await context.waitFor(() =>
      assert.deepEqual(context.readCounts, { publicReads: 3, ownerReads: 3 }),
    );
    await context.act(async () => {
      oldPublic.resolve(json(request("OPEN")));
      oldOwner.resolve(
        json({
          ...request("OPEN"),
          requesterUserId: "owner-1",
          audience: { scope: "GLOBAL" },
          pickupLocation: { label: "Obsolete private pickup", latitude: 36.8, longitude: 10.2 },
        }),
      );
      await Promise.all([oldPublic.promise, oldOwner.promise]);
    });
    assert.equal(context.view.queryByText("Private pickup: Obsolete private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
    await context.act(async () => {
      newPublic.resolve(json(request("OPEN")));
      newOwner.resolve(failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"));
      await Promise.all([newPublic.promise, newOwner.promise]);
    });
    await context.waitFor(() => assert.ok(context.view.getByText("Open")));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByText("Private pickup: Obsolete private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
  } finally {
    context.close();
  }
});

test("Ride Request owner refresh keeps the current owner projection and controls", async () => {
  const context = await setup("OPEN", {
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: json({
      ...request("MATCHED"),
      requesterUserId: "owner-1",
      audience: { scope: "GLOBAL" },
      pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
    }),
  });
  try {
    await context.refresh();
    assert.ok(context.view.getByText("Matched"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
    assert.ok(context.view.getByRole("button", { name: "Mark fulfilled" }));
  } finally {
    context.close();
  }
});

test("owner denial falls back to the current public projection and removes private controls", async () => {
  const context = await setup("OPEN", {
    refreshPublic: json(request("OPEN")),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    await context.refresh();
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark fulfilled" }), null);
    assert.equal(context.view.queryByRole("link", { name: "Edit request" }), null);
  } finally {
    context.close();
  }
});

test("public unavailability does not revoke authorized owner history", async () => {
  const context = await setup("COMPLETED", {
    initialPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: json({
      ...request("COMPLETED"),
      requesterUserId: "owner-1",
      audience: { scope: "GLOBAL" },
      pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
    }),
  });
  try {
    await context.refresh();
    assert.ok(context.view.getByText("Completed"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark fulfilled" }), null);
    assert.equal(context.view.queryByRole("button", { name: "Cancel request" }), null);
    assert.equal(context.view.queryByRole("link", { name: "Edit request" }), null);
  } finally {
    context.close();
  }
});

test("revoked Community access clears previously visible non-owner Request detail", async () => {
  const context = await setup("OPEN", {
    communityId: "community-1",
    initialCommunity: json({
      ...request("OPEN"),
      destinationLocation: { label: "Stadium", latitude: 36.8, longitude: 10.2 },
    }),
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    assert.ok(context.view.getByText("Open"));
    assert.ok(context.view.getByLabelText("Map of Destination: Stadium"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
    await context.refresh();
    assert.equal(context.view.queryByLabelText(/^Map of /), null);
    assert.equal(context.view.queryByRole("button", { name: "View map" }), null);
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    // The closed notice waits for the response panel's own response read; the private content
    // assertions above must already hold without that read.
    await context.waitFor(() =>
      assert.ok(context.view.getByText("This Ride request is no longer open to view.")),
    );
  } finally {
    context.close();
  }
});

test("a public Request that becomes unavailable is removed from detail", async () => {
  const context = await setup("OPEN", {
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("owner authentication revocation removes private owner data", async () => {
  const context = await setup("OPEN", {
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(401, "AUTH_REQUIRED"),
  });
  try {
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
  } finally {
    context.close();
  }
});

test("two authoritative denials clear every previously rendered Request projection", async () => {
  const context = await setup("OPEN", {
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    communityId: "community-1",
    initialCommunity: json(request("OPEN")),
  });
  try {
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

// DELIBERATE TRADEOFF (owner decision): when both reads fail, a previously rendered private owner view
// is no longer confirmed as current, so it is withdrawn instead of being shown as if it were fresh.
// This changes what the screen shows only. Ownership and the server's write authorization are unchanged.
test("both failed Request reads withdraw unconfirmed owner access, offer Retry, and Retry restores it", async () => {
  const ownerRecord = (id: string) =>
    json({
      ...request("OPEN", id),
      requesterUserId: "owner-1",
      audience: { scope: "GLOBAL" },
      pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
    });
  const context = await setup("OPEN", {
    refreshPublic: (count) =>
      count === 2 ? failure(503, "SERVICE_UNAVAILABLE") : json(request("OPEN")),
    refreshOwner: (count, id) =>
      count === 2 ? failure(503, "SERVICE_UNAVAILABLE") : ownerRecord(id),
  });
  try {
    await context.refresh();
    assert.equal(context.view.queryByText("Private pickup: Private pickup") === null, true);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }) === null, true);
    assert.ok(context.view.getByRole("button", { name: "Retry" }));
    assert.ok(context.view.getByText("SERVICE_UNAVAILABLE"));
    context.fireEvent.click(context.view.getByRole("button", { name: "Retry" }));
    await context.waitFor(() =>
      assert.ok(context.view.getByText("Private pickup: Private pickup")),
    );
    assert.ok(context.view.getByRole("button", { name: "Mark matched" }));
  } finally {
    context.close();
  }
});

// DELIBERATE TRADEOFF (owner decision): a temporary owner-read failure is neither proof that the viewer
// is not the owner nor fresh confirmation of owner access. A successful public read stays visible, the
// private pickup and owner controls stay hidden until the owner read succeeds again, and Retry is offered.
test("a temporary owner-read failure keeps the public Request, hides private owner controls and recovers", async () => {
  const context = await setup("OPEN", {
    refreshPublic: json(request("OPEN")),
    refreshOwner: (count, id) =>
      count === 2
        ? failure(503, "SERVICE_UNAVAILABLE")
        : json({
            ...request("OPEN", id),
            requesterUserId: "owner-1",
            audience: { scope: "GLOBAL" },
            pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
          }),
  });
  try {
    await context.refresh();
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup") === null, true);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }) === null, true);
    assert.ok(context.view.getByRole("button", { name: "Retry" }));
    context.fireEvent.click(context.view.getByRole("button", { name: "Retry" }));
    await context.waitFor(() =>
      assert.ok(context.view.getByText("Private pickup: Private pickup")),
    );
  } finally {
    context.close();
  }
});

test("the driver a trip was asked from opens it although it is not public", async () => {
  const context = await setup("OPEN", {
    initialAccountId: "driver-1",
    initialPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    invitation: json(request("OPEN", "request-1")),
  });
  try {
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByRole("link", { name: "Edit request" }), null);
  } finally {
    context.close();
  }
});

test("genuine public non-owner access is removed after its public projection becomes unavailable", async () => {
  const context = await setup("OPEN", {
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
    assert.equal(context.view.queryByRole("link", { name: "Edit request" }), null);
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("genuine Community non-owner access is removed by the Community detail not-found response", async () => {
  const context = await setup("OPEN", {
    communityId: "community-1",
    initialCommunity: json(request("OPEN")),
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("non-owner transient detail failure preserves established access until its own path is denied", async () => {
  const context = await setup("OPEN", {
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    refreshPublic: (readNumber) =>
      readNumber === 2
        ? failure(503, "SERVICE_UNAVAILABLE")
        : failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    await context.refresh();
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("mixed owner denial and public transport failure remove retained private content", async () => {
  const context = await setup("OPEN", {
    refreshPublic: failure(503, "SERVICE_UNAVAILABLE"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("an obsolete successful Request read cannot restore content in a newer denied context", async () => {
  const oldPublic = deferred<Response>();
  const oldOwner = deferred<Response>();
  const context = await setup("OPEN", {
    initialPublic: (id) =>
      id === "request-1" ? json(request("OPEN", id)) : failure(404, "RIDE_REQUEST_NOT_FOUND"),
    initialOwner: (id) =>
      id === "request-1"
        ? json({
            ...request("OPEN", id),
            requesterUserId: "owner-1",
            audience: { scope: "GLOBAL" },
            pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
          })
        : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    refreshPublic: (_count, id) =>
      id === "request-1" ? oldPublic.promise : failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: (_count, id) =>
      id === "request-1" ? oldOwner.promise : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    const readCounts = context.readCounts;
    context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
    await context.waitFor(() =>
      assert.deepEqual(context.readCounts, {
        publicReads: readCounts.publicReads + 1,
        ownerReads: readCounts.ownerReads + 1,
      }),
    );
    context.rerender("request-2");
    await context.waitFor(() =>
      assert.ok(context.view.getByText("This Ride request is no longer open to view.")),
    );
    oldPublic.resolve(json(request("OPEN")));
    oldOwner.resolve(
      json({
        ...request("OPEN"),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("an obsolete access denial cannot clear a newer authorized lifecycle result", async () => {
  const context = await setup("OPEN");
  try {
    context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
    await context.waitFor(() =>
      assert.deepEqual(context.readCounts, { publicReads: 2, ownerReads: 2 }),
    );
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    await context.waitFor(() => assert.ok(context.view.getByText("Matched")));
    context.oldPublicRead.resolve(failure(404, "RIDE_REQUEST_NOT_FOUND"));
    context.oldOwnerRead.resolve(failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(context.view.getByText("Matched"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
  } finally {
    context.close();
  }
});

test("an authorized refresh finishing after a mutation cannot restore the previous lifecycle status", async () => {
  const context = await setup("OPEN");
  try {
    context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
    await context.waitFor(() =>
      assert.deepEqual(context.readCounts, { publicReads: 2, ownerReads: 2 }),
    );
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    await context.waitFor(() => assert.ok(context.view.getByText("Matched")));
    context.oldPublicRead.resolve(json(request("OPEN")));
    context.oldOwnerRead.resolve(
      json({
        ...request("OPEN"),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(context.view.getByText("Matched"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
  } finally {
    context.close();
  }
});

test("a delayed lifecycle mutation cannot restore owner access after refresh denial", async () => {
  const mutation = deferred<Response>();
  const context = await setup("OPEN", {
    refreshPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    mutation: mutation.promise,
  });
  try {
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    mutation.resolve(
      json({
        ...request("MATCHED"),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(context.view.queryByText("Matched"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("a delayed lifecycle mutation cannot restore owner access after a valid public fallback", async () => {
  const mutation = deferred<Response>();
  const context = await setup("OPEN", {
    refreshPublic: json(request("OPEN")),
    refreshOwner: failure(503, "SERVICE_UNAVAILABLE"),
    mutation: mutation.promise,
  });
  try {
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    await context.refresh();
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
    mutation.resolve(
      json({
        ...request("MATCHED"),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Matched"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

// DELIBERATE TRADEOFF (owner decision): an earlier write may have succeeded on the server, but its late
// response must not repaint the private screen after the read state changed. Retry reads the saved result.
test("a pending lifecycle mutation cannot restore private access after both reads fail", async () => {
  const mutation = deferred<Response>();
  const context = await setup("OPEN", {
    refreshPublic: failure(503, "SERVICE_UNAVAILABLE"),
    refreshOwner: failure(503, "SERVICE_UNAVAILABLE"),
    mutation: mutation.promise,
  });
  try {
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    await context.refresh();
    assert.ok(context.view.getByRole("button", { name: "Retry" }));
    mutation.resolve(
      json({
        ...request("MATCHED"),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(context.view.queryByText("Matched") === null, true);
    assert.equal(context.view.queryByText("Private pickup: Private pickup") === null, true);
  } finally {
    context.close();
  }
});

test("a lifecycle mutation response from an obsolete Request context is ignored", async () => {
  const mutation = deferred<Response>();
  const context = await setup("OPEN", {
    initialPublic: (id) => json(request("OPEN", id)),
    initialOwner: (id) =>
      id === "request-1"
        ? json({
            ...request("OPEN", id),
            requesterUserId: "owner-1",
            audience: { scope: "GLOBAL" },
            pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
          })
        : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    mutation: mutation.promise,
  });
  try {
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    context.rerender("request-2");
    await context.waitFor(() => assert.ok(context.view.getByText("Open")));
    mutation.resolve(
      json({
        ...request("MATCHED", "request-1"),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Matched"), null);
    assert.equal(context.view.container.textContent?.includes("Private pickup:"), false);
  } finally {
    context.close();
  }
});

test("an obsolete mutation failure cannot overwrite the current Request error or busy state", async () => {
  const mutation = deferred<Response>();
  const context = await setup("OPEN", {
    initialPublic: (id) =>
      id === "request-1" ? json(request("OPEN", id)) : failure(404, "RIDE_REQUEST_NOT_FOUND"),
    initialOwner: (id) =>
      id === "request-1"
        ? json({
            ...request("OPEN", id),
            requesterUserId: "owner-1",
            audience: { scope: "GLOBAL" },
            pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
          })
        : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    mutation: mutation.promise,
  });
  try {
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    context.rerender("request-2");
    await context.waitFor(() =>
      assert.ok(context.view.getByText("This Ride request is no longer open to view.")),
    );
    mutation.reject(new TypeError("Request failed"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(context.view.getByText("This Ride request is no longer open to view."));
    assert.equal(context.view.container.textContent?.includes("Request failed"), false);
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Loading Ride request…"), null);
  } finally {
    context.close();
  }
});

test("a lifecycle mutation response from an obsolete Community context is ignored", async () => {
  const mutation = deferred<Response>();
  const communityAudience = {
    scope: "COMMUNITY",
    communities: [{ id: "community-1", name: "Test Community", slug: "test-community" }],
  };
  const context = await setup("OPEN", {
    communityId: "community-1",
    initialCommunity: () => json(request("OPEN")),
    initialOwner: (_id, community) =>
      community === "community-1"
        ? json({
            ...request("OPEN"),
            requesterUserId: "owner-1",
            audience: communityAudience,
            pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
          })
        : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    mutation: mutation.promise,
  });
  try {
    context.fireEvent.click(context.view.getByRole("button", { name: "Mark matched" }));
    context.rerenderCommunity("community-2");
    await context.waitFor(() => assert.ok(context.view.getByText("Open")));
    mutation.resolve(
      json({
        ...request("MATCHED"),
        requesterUserId: "owner-1",
        audience: communityAudience,
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(context.view.getByText("Open"));
    assert.equal(context.view.queryByText("Matched"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("responses from an obsolete Community context cannot replace the current context", async () => {
  const oldPublic = deferred<Response>();
  const oldOwner = deferred<Response>();
  const communityAudience = {
    scope: "COMMUNITY",
    communities: [{ id: "community-1", name: "Test Community", slug: "test-community" }],
  };
  const context = await setup("OPEN", {
    communityId: "community-1",
    initialCommunity: (_id, community) =>
      community === "community-1" ? json(request("OPEN")) : failure(404, "RIDE_REQUEST_NOT_FOUND"),
    initialOwner: (_id, community) =>
      community === "community-1"
        ? json({
            ...request("OPEN"),
            requesterUserId: "owner-1",
            audience: communityAudience,
            pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
          })
        : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    refreshPublic: (count) =>
      count === 2 ? oldPublic.promise : failure(404, "RIDE_REQUEST_NOT_FOUND"),
    refreshOwner: (count) =>
      count === 2 ? oldOwner.promise : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
    await context.waitFor(() =>
      assert.deepEqual(context.readCounts, { publicReads: 2, ownerReads: 2 }),
    );
    context.rerenderCommunity("community-2");
    await context.waitFor(() =>
      assert.ok(context.view.getByText("This Ride request is no longer open to view.")),
    );
    oldPublic.resolve(json(request("OPEN")));
    oldOwner.resolve(
      json({
        ...request("OPEN"),
        requesterUserId: "owner-1",
        audience: communityAudience,
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(context.view.queryByText("Open"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("successful retry restores access after the current detail was denied", async () => {
  const context = await setup("OPEN", {
    refreshPublic: (count) =>
      count === 2 ? failure(404, "RIDE_REQUEST_NOT_FOUND") : json(request("OPEN")),
    refreshOwner: (count, id) =>
      count === 2
        ? failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN")
        : json({
            ...request("OPEN", id),
            requesterUserId: "owner-1",
            audience: { scope: "GLOBAL" },
            pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
          }),
  });
  try {
    await context.refresh();
    assert.equal(context.view.queryByText("Open"), null);
    await context.refresh();
    assert.ok(context.view.getByText("Open"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
    assert.ok(context.view.getByRole("button", { name: "Mark matched" }));
  } finally {
    context.close();
  }
});

for (const [initialStatus, action, finalStatus] of [
  ["OPEN", "Mark matched", "MATCHED"],
  ["OPEN", "Mark fulfilled", "COMPLETED"],
  ["OPEN", "Cancel request", "CANCELLED"],
  ["MATCHED", "Mark fulfilled", "COMPLETED"],
  ["MATCHED", "Cancel request", "CANCELLED"],
] as const) {
  test(`Ride Request ${initialStatus} to ${finalStatus} applies after an authorized background refresh`, async () => {
    const mutation = deferred<Response>();
    const ownerRecord = (status: string, id = "request-1") =>
      json({
        ...request(status, id),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      });
    const context = await setup(initialStatus, {
      initialPublic:
        initialStatus === "OPEN" ? json(request("OPEN")) : failure(404, "RIDE_REQUEST_NOT_FOUND"),
      refreshPublic:
        initialStatus === "OPEN" ? json(request("OPEN")) : failure(404, "RIDE_REQUEST_NOT_FOUND"),
      refreshOwner: ownerRecord(initialStatus),
      mutation: mutation.promise,
    });
    try {
      assert.ok(context.view.getByText(statusLabel(initialStatus)));
      context.fireEvent.click(context.view.getByRole("button", { name: action }));
      assert.equal(
        context.view.getByRole("button", { name: action }).hasAttribute("disabled"),
        true,
      );
      const beforeRefresh = context.readCounts;
      context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
      await context.waitFor(() =>
        assert.deepEqual(context.readCounts, {
          publicReads: beforeRefresh.publicReads + 1,
          ownerReads: beforeRefresh.ownerReads + 1,
        }),
      );
      await context.waitFor(() => assert.ok(context.view.getByText(statusLabel(initialStatus))));
      assert.ok(context.view.getByText("Private pickup: Private pickup"));
      assert.equal(context.view.queryByText("Loading Ride request…"), null);
      mutation.resolve(ownerRecord(finalStatus));
      await context.waitFor(() => assert.ok(context.view.getByText(statusLabel(finalStatus))));
      assert.equal(context.view.queryByRole("button", { name: action }), null);
      assert.equal(
        context.view.getByText(/^Private pickup:/).textContent,
        "Private pickup: Private pickup",
      );
      assert.equal(context.view.queryByText("Loading Ride request…"), null);
      const remainingActions = context.view.queryAllByRole("button");
      assert.ok(remainingActions.every((button) => !button.hasAttribute("disabled")));
    } finally {
      context.close();
    }
  });
}

test("a driver sees the saved journey direction from the public Request read, never a private pickup", async () => {
  const context = await setup("OPEN", {
    initialPublic: json({ ...request("OPEN"), matchDayLeg: "OFF_GAME", endpointPolicy: null }),
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    assert.ok(context.view.getByText("Match Day · Ride from the game"));
    assert.equal(context.view.queryByText(/Private pickup/) === null, true);
    assert.equal(context.view.queryByText(/^Match:/), null, "no teams were named");
  } finally {
    context.close();
  }
});

test("a driver reads the match on the request when the passenger named the teams", async () => {
  const context = await setup("OPEN", {
    initialPublic: json({
      ...request("OPEN"),
      matchDayLeg: "TO_GAME",
      endpointPolicy: null,
      teams: { teamA: "Espérance", teamB: "Club Africain" },
    }),
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    assert.ok(context.view.getByText("Match: Espérance vs Club Africain"));
  } finally {
    context.close();
  }
});

const savedResponse = (status: string) =>
  json({
    response: {
      id: "response-1",
      rideRequestId: "request-1",
      status,
      createdAt: "2026-12-01T10:00:00.000Z",
      respondedAt: status === "OFFERED" ? null : "2026-12-01T10:05:00.000Z",
    },
    canRespond: false,
  });
const closedToDriver = () => ({
  noInitialRequest: true,
  initialPublic: failure(404, "RIDE_REQUEST_NOT_FOUND"),
  initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
});

for (const [status, outcome] of [
  ["ACCEPTED", "You are the selected driver"],
  ["REJECTED", "Your response was declined"],
  ["OFFERED", "No decision is pending from you now"],
] as const)
  test(`a driver whose ${status} response is saved sees it after the Request closes, with My Rides and no private data`, async () => {
    const context = await setup("MATCHED", {
      ...closedToDriver(),
      ownResponse: savedResponse(status),
    });
    try {
      await context.waitFor(() => assert.ok(context.view.getByText(outcome)));
      // Only the page that merely could not load the Request says "Response saved", never "Pending".
      assert.equal(!!context.view.queryByText("Response saved"), status === "OFFERED");
      assert.equal(context.view.queryByText("Pending"), null);
      assert.ok(context.view.getByRole("link", { name: "My Rides" }));
      assert.equal(context.view.queryByText(/owner access required/i), null);
      assert.equal(context.view.queryByRole("button", { name: "Offer a lift" }), null);
      assert.equal(context.view.queryByRole("button", { name: "Accept" }), null);
      assert.equal(context.view.queryByText(/Private pickup/), null);
    } finally {
      context.close();
    }
  });

test("a viewer with no saved response gets a neutral closed message, not an owner-access error", async () => {
  const context = await setup("MATCHED", closedToDriver());
  try {
    await context.waitFor(() =>
      assert.ok(context.view.getByText("This Ride request is no longer open to view.")),
    );
    assert.equal(context.view.queryByText(/owner access required/i), null);
    assert.equal(context.view.queryByText("YOUR RESPONSE"), null);
    assert.ok(context.view.getByRole("link", { name: "My Rides" }));
  } finally {
    context.close();
  }
});

test("a temporary failure reading the driver's own response keeps Retry instead of claiming denial", async () => {
  const context = await setup("MATCHED", {
    ...closedToDriver(),
    ownResponse: failure(503, "UNAVAILABLE"),
  });
  try {
    await context.waitFor(() => assert.ok(context.view.getByRole("button", { name: "Retry" })));
    assert.equal(context.view.queryByText("Accepted"), null);
  } finally {
    context.close();
  }
});

test("a server fault on the public read is not treated as the Request being closed", async () => {
  const context = await setup("MATCHED", {
    noInitialRequest: true,
    initialPublic: failure(503, "UNAVAILABLE"),
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    ownResponse: savedResponse("ACCEPTED"),
  });
  try {
    await context.waitFor(() => assert.ok(context.view.getByRole("button", { name: "Retry" })));
    assert.equal(context.view.queryByText("This Ride request is no longer open to view."), null);
    assert.equal(context.view.queryByText("You are the selected driver"), null);
  } finally {
    context.close();
  }
});

test("Request detail shows the authorized destination map with a View map action and never invents one", async () => {
  const destination = { label: "Stadium", latitude: 36.8, longitude: 10.2 };
  const publicViewer = await setup("OPEN", {
    initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    initialPublic: json({ ...request("OPEN"), destinationLocation: destination }),
  });
  try {
    assert.ok(publicViewer.view.getByLabelText("Map of Destination: Stadium"));
    const expand = publicViewer.view.getByRole("button", { name: "View map" });
    assert.equal(expand.getAttribute("aria-expanded"), "false");
    publicViewer.fireEvent.click(expand);
    const collapse = publicViewer.view.getByRole("button", { name: "Collapse map" });
    assert.equal(collapse.getAttribute("aria-expanded"), "true");
    assert.equal(publicViewer.view.queryByText(/Private pickup/), null);
  } finally {
    publicViewer.close();
  }

  const owner = await setup("OPEN", {
    initialOwner: json({
      ...request("OPEN"),
      requesterUserId: "owner-1",
      audience: { scope: "GLOBAL" },
      pickupLocation: { label: "Private pickup", latitude: 36.1, longitude: 10.1 },
      destinationLocation: destination,
    }),
  });
  try {
    assert.ok(owner.view.getByText("Private pickup: Private pickup"));
    assert.ok(owner.view.getByLabelText("Map of Destination: Stadium"));
  } finally {
    owner.close();
  }

  for (const destinationLocation of [undefined, null, { ...destination, latitude: 200 }]) {
    const absent = await setup("OPEN", {
      initialOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
      initialPublic: json({ ...request("OPEN"), destinationLocation }),
    });
    try {
      assert.equal(absent.view.queryByRole("button", { name: "View map" }), null);
      assert.equal(absent.view.queryByLabelText(/^Map of /), null);
    } finally {
      absent.close();
    }
  }
});
