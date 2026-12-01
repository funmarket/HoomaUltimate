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
    readonly communityId?: string;
    readonly refreshPublic?:
      | Response
      | Promise<Response>
      | ((readNumber: number, requestId: string) => Response | Promise<Response>);
    readonly refreshOwner?:
      | Response
      | Promise<Response>
      | ((readNumber: number, requestId: string) => Response | Promise<Response>);
    readonly mutation?: Response | Promise<Response>;
  } = {},
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: `http://localhost/${options.communityId ? `?community=${options.communityId}` : ""}`,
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
    const requestId = url.match(/\/requests\/([^/?]+)(?:\/[^/?]+)?(?:\?|$)/)?.[1];
    if (url.includes("/api/public/v1/page-banners/"))
      return json({ error: { message: "off" } }, 404);
    if (requestId && method === "GET" && !url.endsWith("/manage")) {
      publicReads++;
      return publicReads === 1
        ? json(request(initialStatus, requestId))
        : typeof options.refreshPublic === "function"
          ? options.refreshPublic(publicReads, requestId)
          : (options.refreshPublic ?? oldPublicRead.promise);
    }
    if (requestId && url.endsWith("/manage")) {
      ownerReads++;
      const ownerRequest = {
        ...request(initialStatus, requestId),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      };
      return ownerReads === 1
        ? json(ownerRequest)
        : typeof options.refreshOwner === "function"
          ? options.refreshOwner(ownerReads, requestId)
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
    rerender(requestId: string) {
      view.rerender(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://api.test" } },
          React.createElement(RideRequestDetailPage, { requestId }),
        ),
      );
    },
    rerenderCommunity(communityId: string) {
      dom.reconfigure({ url: `http://localhost/?community=${communityId}` });
      view.rerender(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://api.test" } },
          React.createElement(RideRequestDetailPage, { requestId: "request-1" }),
        ),
      );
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

test("Ride Request owner refresh keeps the current owner projection and controls", async () => {
  const context = await setup("OPEN", {
    refreshPublic: json(request("MATCHED")),
    refreshOwner: json({
      ...request("MATCHED"),
      requesterUserId: "owner-1",
      audience: { scope: "GLOBAL" },
      pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
    }),
  });
  try {
    await context.refresh();
    assert.ok(context.view.getByText("RIDE REQUEST · MATCHED"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
    assert.ok(context.view.getByRole("button", { name: "Mark fulfilled" }));
  } finally {
    context.close();
  }
});

test("owner denial falls back to the current public projection and removes private controls", async () => {
  const context = await setup("OPEN", {
    refreshPublic: json(request("MATCHED")),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    await context.refresh();
    assert.ok(context.view.getByText("RIDE REQUEST · MATCHED"));
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark fulfilled" }), null);
    assert.equal(context.view.queryByRole("link", { name: "Edit request" }), null);
  } finally {
    context.close();
  }
});

test("public unavailability does not revoke authorized owner history", async () => {
  const context = await setup("COMPLETED", {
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
    assert.ok(context.view.getByText("RIDE REQUEST · COMPLETED"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
  } finally {
    context.close();
  }
});

test("revoked Community access clears previously visible Request detail", async () => {
  const context = await setup("OPEN", {
    communityId: "community-1",
    refreshPublic: failure(403, "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    await context.refresh();
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.ok(context.view.getByText("RIDE_REQUEST_MANAGE_FORBIDDEN"));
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
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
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
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
    assert.equal(context.view.queryByRole("button", { name: "Mark matched" }), null);
  } finally {
    context.close();
  }
});

test("two authoritative denials clear every previously rendered Request projection", async () => {
  const context = await setup("OPEN", {
    refreshPublic: failure(403, "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN"),
    refreshOwner: failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
    communityId: "community-1",
  });
  try {
    await context.refresh();
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("recoverable refresh failures preserve previously authorized detail", async () => {
  const context = await setup("OPEN", {
    refreshPublic: failure(503, "SERVICE_UNAVAILABLE"),
    refreshOwner: failure(503, "SERVICE_UNAVAILABLE"),
  });
  try {
    await context.refresh();
    assert.ok(context.view.getByText("RIDE REQUEST · OPEN"));
    assert.ok(context.view.getByText("Private pickup: Private pickup"));
    assert.ok(context.view.getByText("SERVICE_UNAVAILABLE"));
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
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("an obsolete successful Request read cannot restore content in a newer denied context", async () => {
  const oldPublic = deferred<Response>();
  const oldOwner = deferred<Response>();
  const context = await setup("OPEN", {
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
    await context.waitFor(() => assert.ok(context.view.getByText("RIDE_REQUEST_MANAGE_FORBIDDEN")));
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
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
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
    await context.waitFor(() => assert.ok(context.view.getByText("RIDE REQUEST · MATCHED")));
    context.oldPublicRead.resolve(failure(404, "RIDE_REQUEST_NOT_FOUND"));
    context.oldOwnerRead.resolve(failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(context.view.getByText("RIDE REQUEST · MATCHED"));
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
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
    mutation.resolve(
      json({
        ...request("MATCHED"),
        requesterUserId: "owner-1",
        audience: { scope: "GLOBAL" },
        pickupLocation: { label: "Private pickup", latitude: 36.8, longitude: 10.2 },
      }),
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(context.view.queryByText("RIDE REQUEST · MATCHED"), null);
    assert.equal(context.view.queryByText("Private pickup: Private pickup"), null);
  } finally {
    context.close();
  }
});

test("responses from an obsolete Community context cannot replace the current context", async () => {
  const oldPublic = deferred<Response>();
  const oldOwner = deferred<Response>();
  const context = await setup("OPEN", {
    communityId: "community-1",
    refreshPublic: (count) =>
      count === 2 ? oldPublic.promise : failure(403, "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN"),
    refreshOwner: (count) =>
      count === 2 ? oldOwner.promise : failure(403, "RIDE_REQUEST_MANAGE_FORBIDDEN"),
  });
  try {
    context.dom.window.document.dispatchEvent(new context.dom.window.Event("visibilitychange"));
    await context.waitFor(() =>
      assert.deepEqual(context.readCounts, { publicReads: 2, ownerReads: 2 }),
    );
    context.rerenderCommunity("community-2");
    await context.waitFor(() => assert.ok(context.view.getByText("RIDE_REQUEST_MANAGE_FORBIDDEN")));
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
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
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
    assert.equal(context.view.queryByText("RIDE REQUEST · OPEN"), null);
    await context.refresh();
    assert.ok(context.view.getByText("RIDE REQUEST · OPEN"));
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
