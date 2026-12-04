import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

type Source = "product" | "legacy";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

function request(source: Source, label: string, time: string) {
  return {
    id: label,
    ...(source === "product" ? { kind: "V2", productId: "REQUEST_RIDE" } : { context: "GENERAL" }),
    status: "OPEN",
    pickupAreaLabel: "Tunis",
    destination: { type: "CUSTOM", label },
    desiredDepartureAt: time,
    expiresAt: time,
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
  };
}

async function renderActivity(read: (source: Source, cursor: string | null) => Promise<Response>) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides/requests",
  });
  const globals = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
  };
  const previous = Object.keys(globals).map(
    (key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const,
  );
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideActivity } = await import("../packages/frontend/src/rides/RideActivity");
  const originalFetch = globalThis.fetch;
  const reads: Record<Source, Array<string | null>> = { product: [], legacy: [] };

  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    assert.match(url.pathname, /^\/api\/public\/v1\/rides\/(v2\/)?requests$/);
    const source = url.pathname.includes("/v2/") ? "product" : "legacy";
    const cursor = url.searchParams.get("cursor");
    reads[source].push(cursor);
    return read(source, cursor);
  };

  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(RideActivity, { initialSide: "requests", browse: true }),
      ),
    ),
  );

  return {
    view,
    reads,
    waitFor,
    click(name: string) {
      fireEvent.click(view.getByRole("button", { name }));
    },
    close() {
      cleanup();
      globalThis.fetch = originalFetch;
      dom.window.close();
      for (const [key, descriptor] of [...previous, ["React", previousReact] as const]) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
    },
  };
}

for (const failed of ["product", "legacy"] as const) {
  const healthy = failed === "product" ? "legacy" : "product";
  test(`Ride activity displays and paginates the ${healthy} source while ${failed} fails and retries independently`, async () => {
    const time = new Date(Date.now() + 60_000 * 15).toISOString();
    const initialFailure = deferred<Response>();
    let failedSourceReadCount = 0;
    const first = request(healthy, "Available first", time);
    const second = request(healthy, "Available second", time);
    const recovered = request(failed, "Recovered first", time);
    const page = (item: ReturnType<typeof request>, nextCursor: string | null = null) =>
      Response.json({ items: [item], nextCursor });
    const context = await renderActivity(async (source, cursor) => {
      if (source === healthy) return cursor === null ? page(first, "healthy-next") : page(second);
      return ++failedSourceReadCount === 1
        ? initialFailure.promise
        : page(recovered, "failed-next");
    });
    try {
      const { view, waitFor, reads } = context;
      await waitFor(() => assert.ok(view.getByRole("link", { name: /Available first/ })));
      initialFailure.resolve(Response.json({ error: { message: "Try again" } }, { status: 503 }));
      await waitFor(() =>
        assert.match(
          view.getByRole("alert").textContent ?? "",
          failed === "product" ? /Current rides are unavailable/ : /Legacy rides are unavailable/,
        ),
      );
      assert.ok(view.getByRole("link", { name: /Available first/ }));
      assert.equal(view.queryByText("No active requests yet."), null);
      context.click("Load more");
      await waitFor(() => assert.ok(view.getByRole("link", { name: /Available second/ })));
      assert.deepEqual(reads[healthy], [null, "healthy-next"]);
      assert.deepEqual(reads[failed], [null]);

      context.click("Retry");
      await waitFor(() => assert.ok(view.getByRole("link", { name: /Recovered first/ })));
      assert.deepEqual(reads[healthy], [null, "healthy-next"]);
      assert.deepEqual(reads[failed], [null, null]);
      assert.equal(view.queryByRole("alert"), null);
      assert.ok(view.getByRole("link", { name: /Available second/ }));
      assert.equal(
        view.getByRole("link", { name: /Recovered first/ }).getAttribute("href"),
        `/rides/requests/Recovered%20first${failed === "product" ? "?version=v2" : ""}`,
      );

      context.click("Refresh");
      await waitFor(() => assert.ok(view.getByRole("button", { name: "Refresh" })));
      assert.deepEqual(reads[healthy], [null, "healthy-next", null, "healthy-next"]);
      assert.deepEqual(reads[failed], [null, null, null]);
      assert.ok(view.getByRole("link", { name: /Available second/ }));
    } finally {
      context.close();
    }
  });
}

test("Ride activity retains loaded rows on a later-page failure and retries at that source's original cursor", async () => {
  const time = new Date(Date.now() + 60_000 * 15).toISOString();
  let productMore = 0;
  const context = await renderActivity(async (source, cursor) => {
    if (source === "product" && cursor === "product-next" && productMore++ === 0)
      return Response.json({ error: { message: "Next page failed" } }, { status: 503 });
    return Response.json({
      items: [request(source, `${source} ${cursor === null ? "first" : "second"}`, time)],
      nextCursor: cursor === null ? `${source}-next` : null,
    });
  });
  try {
    const { view, waitFor, reads } = context;
    await waitFor(() => assert.ok(view.getByRole("link", { name: /legacy first/ })));
    context.click("Load more");
    await waitFor(() => assert.ok(view.getByRole("link", { name: /legacy second/ })));
    assert.ok(view.getByRole("link", { name: /product first/ }));
    assert.match(view.getByRole("alert").textContent ?? "", /Next page failed/);
    context.click("Retry");
    await waitFor(() => assert.ok(view.getByRole("link", { name: /product second/ })));
    assert.deepEqual(reads.product, [null, "product-next", "product-next"]);
    assert.deepEqual(reads.legacy, [null, "legacy-next"]);
    assert.equal(view.queryByRole("alert"), null);
    assert.equal(view.queryByRole("button", { name: "Load more" }), null);
  } finally {
    context.close();
  }
});

test("Ride activity expires a retained row while both refresh requests are still pending", async () => {
  const pending = deferred<Response>();
  const initialReads = new Set<Source>();
  const context = await renderActivity(async (source) => {
    if (initialReads.has(source)) return pending.promise;
    initialReads.add(source);
    const time = new Date(Date.now() + (source === "product" ? 500 : 60_000)).toISOString();
    return Response.json({ items: [request(source, `${source} active`, time)], nextCursor: null });
  });
  try {
    const { view, waitFor } = context;
    await waitFor(() => assert.ok(view.getByRole("link", { name: /product active/ })));
    await waitFor(() => assert.ok(view.getByRole("link", { name: /legacy active/ })));
    context.click("Refresh");
    await waitFor(() => assert.ok(!view.queryByRole("link", { name: /product active/ })), {
      timeout: 2500,
    });
    assert.ok(view.getByRole("link", { name: /legacy active/ }));
    assert.ok(view.getByRole("button", { name: "Refreshing…" }));
  } finally {
    context.close();
    pending.resolve(Response.json({ items: [], nextCursor: null }));
  }
});
