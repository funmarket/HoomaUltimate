import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason: unknown): void;
}

function deferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

function pitch(placeId: string, name: string) {
  return {
    id: `pitch-${placeId}`,
    summary: null,
    hourlyRateMinor: 5000,
    currency: "TND",
    place: {
      id: placeId,
      slug: placeId,
      name,
      address: "1 Field Road",
      city: "Tunis",
      houma: "Centre",
      countryCode: "TN",
      timezone: "Africa/Tunis",
      latitude: null,
      longitude: null,
      phone: null,
      websiteUrl: null,
      imageUrl: null,
      images: [],
      description: null,
      category: "SPORTS_VENUE",
      email: null,
      menuItems: [],
      submissionOrigin: "OWNER",
    },
  };
}

async function setup(fetcher: typeof fetch) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/place-a",
  });
  const globals = [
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
    globals.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  for (const key of globals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = fetcher;

  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { act, cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchDetailPage } = await import("../packages/frontend/src/pitch/PitchDetailPage.tsx");
  const transport = { baseUrl: "http://localhost" };
  function renderPage(placeId: string) {
    return React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(PitchDetailPage, { placeId }),
    );
  }
  const view = render(renderPage("place-a"));
  return {
    dom,
    view,
    fireEvent,
    waitFor,
    act,
    navigate: (placeId: string) => view.rerender(renderPage(placeId)),
    cleanup: () => {
      cleanup();
      globalThis.fetch = originalFetch;
      for (const [key, descriptor] of previous) {
        if (descriptor) Object.defineProperty(globalThis, key, descriptor);
        else Reflect.deleteProperty(globalThis, key);
      }
      if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
      else Reflect.deleteProperty(globalThis, "React");
      dom.window.close();
    },
  };
}

test("a delayed previous venue response and ownership result cannot replace the current venue", async () => {
  const previousPitch = deferred<Response>();
  const previousOwnership = deferred<Response>();
  const requested: string[] = [];
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requested.push(url.pathname);
    if (url.pathname === "/api/public/v1/pitch/place-a") return previousPitch.promise;
    if (url.pathname === "/api/public/v1/places/place-a/ownership-status")
      return previousOwnership.promise;
    if (url.pathname === "/api/public/v1/pitch/place-b")
      return Response.json(pitch("place-b", "Pitch B"));
    if (url.pathname === "/api/public/v1/places/place-b/ownership-status")
      return Response.json({ verified: false });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher);

  try {
    page.navigate("place-b");
    await page.waitFor(() => assert.ok(requested.includes("/api/public/v1/pitch/place-b")));
    assert.ok(await page.view.findByRole("heading", { name: "Pitch B" }));
    assert.ok(page.view.getByRole("button", { name: "Own this pitch?" }));
    assert.equal(page.view.queryByRole("link", { name: "Manage pitch" }), null);

    await page.act(async () => {
      previousPitch.resolve(Response.json(pitch("place-a", "Pitch A")));
      previousOwnership.resolve(Response.json({ verified: true }));
      await Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.ok(page.view.getByRole("heading", { name: "Pitch B" }));
    assert.ok(page.view.getByRole("button", { name: "Own this pitch?" }));
    assert.equal(page.view.queryByRole("link", { name: "Manage pitch" }), null);
  } finally {
    page.cleanup();
  }
});

test("an obsolete venue completion cannot end the current venue loading state", async () => {
  const previousPitch = deferred<Response>();
  const currentPitch = deferred<Response>();
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/public/v1/pitch/place-a") return previousPitch.promise;
    if (url.pathname === "/api/public/v1/places/place-a/ownership-status")
      return Response.json({ verified: false });
    if (url.pathname === "/api/public/v1/pitch/place-b") return currentPitch.promise;
    if (url.pathname === "/api/public/v1/places/place-b/ownership-status")
      return Response.json({ verified: false });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher);

  try {
    page.navigate("place-b");
    assert.ok(page.view.getByText("Loading pitch…"));
    await page.act(async () => {
      previousPitch.resolve(Response.json(pitch("place-a", "Pitch A")));
      await Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(page.view.getByText("Loading pitch…"));
    assert.equal(page.view.queryByRole("heading", { name: "Pitch A" }), null);

    await page.act(async () => {
      currentPitch.resolve(Response.json(pitch("place-b", "Pitch B")));
      await Promise.resolve();
    });
    assert.ok(await page.view.findByRole("heading", { name: "Pitch B" }));
  } finally {
    page.cleanup();
  }
});

test("a delayed old-place failure cannot replace the current place error", async () => {
  const previousPitch = deferred<Response>();
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/public/v1/pitch/place-a") return previousPitch.promise;
    if (url.pathname === "/api/public/v1/places/place-a/ownership-status")
      return Response.json({ verified: false });
    if (url.pathname === "/api/public/v1/pitch/place-b")
      return Response.json({ message: "Venue B unavailable" }, { status: 503 });
    if (url.pathname === "/api/public/v1/places/place-b/ownership-status")
      return Response.json({ verified: false });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher);

  try {
    page.navigate("place-b");
    assert.ok(await page.view.findByText("Request failed (503)"));
    await page.act(async () => {
      previousPitch.reject(new Error("Venue A delayed failure"));
      await Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(page.view.getByText("Request failed (503)"));
    assert.equal(page.view.queryByText("Venue A delayed failure"), null);
  } finally {
    page.cleanup();
  }
});

test("a claim submitted for the old venue cannot change the new venue state", async () => {
  const claimResponse = deferred<Response>();
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/public/v1/pitch/place-a")
      return Response.json(pitch("place-a", "Pitch A"));
    if (url.pathname === "/api/public/v1/pitch/place-b")
      return Response.json(pitch("place-b", "Pitch B"));
    if (url.pathname.endsWith("/ownership-status")) return Response.json({ verified: false });
    if (url.pathname === "/api/v1/places/place-a/ownership-claims") return claimResponse.promise;
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher);

  try {
    await page.view.findByRole("heading", { level: 1, name: "Pitch A" });
    page.fireEvent.click(page.view.getByRole("button", { name: "Own this pitch?" }));
    const evidence = page.view.getByLabelText("Ownership or management evidence");
    page.fireEvent.change(evidence, { target: { value: "I manage this venue directly" } });
    page.fireEvent.submit(page.view.container.querySelector(".pitch-claim-form")!);
    page.navigate("place-b");
    await page.view.findByRole("heading", { name: "Pitch B" });
    await page.act(async () => {
      claimResponse.resolve(Response.json({ ok: true }, { status: 201 }));
      await Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(page.view.queryByText("Ownership claim submitted for App review."), null);
    assert.ok(page.view.getByRole("button", { name: "Own this pitch?" }));
  } finally {
    page.cleanup();
  }
});
