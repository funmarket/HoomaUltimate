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

function pitch(placeId: string, name: string, hasActiveVerifiedOwnership = false) {
  return {
    id: `pitch-${placeId}`,
    directorySource: "OWNER",
    hasActiveVerifiedOwnership,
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

async function setup(fetcher: typeof fetch, url = "http://localhost/pitch/place-a") {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url,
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
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider: FrontendProvider } =
    await import("../packages/frontend/src/context.tsx");
  const HoomaFrontendProvider = (props: React.ComponentProps<typeof FrontendProvider>) =>
    React.createElement(MemoryRouter, null, React.createElement(FrontendProvider, props));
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

test("public Pitch detail puts the gallery first and opens the booking calendar from Book Pitch", async () => {
  const venue = pitch("place-a", "Pitch A");
  const page = await setup((async (input: RequestInfo | URL) => {
    const { pathname } = new URL(String(input));
    if (pathname === "/api/public/v1/pitch/place-a")
      return Response.json({
        ...venue,
        summary: "A floodlit football pitch.",
        place: { ...venue.place, imageUrl: "https://example.test/pitch.jpg" },
      });
    if (pathname.endsWith("/ownership-status")) return Response.json({ verified: false });
    return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  }) as typeof fetch);

  try {
    const description = await page.view.findByText("A floodlit football pitch.", {
      selector: ".pitch-detail-about__panel p",
    });
    const gallery = page.view.getByRole("region", { name: "Pitch A photos" });
    assert.equal(page.view.queryByRole("region", { name: "Reserve a Pitch" }), null);
    page.fireEvent.click(page.view.getByRole("button", { name: "Book Pitch" }));
    assert.ok(await page.view.findByRole("region", { name: "Reserve a Pitch" }));
    const following = page.dom.window.Node.DOCUMENT_POSITION_FOLLOWING;
    assert.ok(gallery.compareDocumentPosition(description) & following);
  } finally {
    page.cleanup();
  }
});

test("active verified venue ownership suppresses claim UI for unrelated viewers and ?claim=1", async () => {
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/public/v1/pitch/place-a")
      return Response.json(pitch("place-a", "Pitch A", true));
    if (url.pathname === "/api/public/v1/places/place-a/ownership-status")
      return Response.json({ verified: false });
    if (url.pathname.endsWith("/listing-editor"))
      return Response.json({ code: "PITCH_LISTING_EDIT_FORBIDDEN" }, { status: 403 });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher, "http://localhost/pitch/place-a?claim=1");

  try {
    await page.view.findByRole("heading", { level: 1, name: "Pitch A" });
    assert.equal(page.view.queryByRole("button", { name: "Own this pitch?" }), null);
    assert.equal(page.view.queryByRole("heading", { name: "CLAIM THIS PITCH" }), null);
    assert.equal(page.view.container.querySelector(".pitch-claim-form"), null);
    assert.equal(page.view.queryByRole("link", { name: "Manage pitch" }), null);
  } finally {
    page.cleanup();
  }
});

test("an authorized original publisher receives the narrowly scoped Edit Pitch action", async () => {
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/public/v1/pitch/place-a")
      return Response.json(pitch("place-a", "Pitch A"));
    if (url.pathname.endsWith("/ownership-status")) return Response.json({ verified: false });
    if (url.pathname.endsWith("/listing-editor"))
      return Response.json({
        place: {
          id: "place-a",
          slug: "place-a",
          name: "Pitch A",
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
          submissionOrigin: "FANHUB",
          moderationStatus: "APPROVED",
          archivedAt: null,
        },
        role: "ORIGINAL_PUBLISHER",
        summary: "Pitch A public summary.",
      });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher);

  try {
    await page.view.findByRole("heading", { level: 1, name: "Pitch A" });
    page.fireEvent.click(await page.view.findByRole("button", { name: "More" }));
    const edit = await page.view.findByRole("link", { name: "Edit Pitch" });
    assert.equal(edit.getAttribute("href"), "/pitch/edit?placeId=place-a");
  } finally {
    page.cleanup();
  }
});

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
    if (url.pathname.endsWith("/listing-editor"))
      return Response.json({ code: "PITCH_LISTING_EDIT_FORBIDDEN" }, { status: 403 });
    if (url.pathname === "/api/public/v1/pitch/place-b")
      return Response.json(pitch("place-b", "Pitch B"));
    if (url.pathname === "/api/public/v1/places/place-b/ownership-status")
      return Response.json({ verified: false });
    if (url.pathname.endsWith("/listing-editor"))
      return Response.json({ code: "PITCH_LISTING_EDIT_FORBIDDEN" }, { status: 403 });
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher);

  try {
    page.navigate("place-b");
    await page.waitFor(() => assert.ok(requested.includes("/api/public/v1/pitch/place-b")));
    assert.ok(await page.view.findByRole("heading", { name: "Pitch B" }));
    if (!page.view.queryByRole("button", { name: "Own this pitch?" }))
      page.fireEvent.click(page.view.getByRole("button", { name: "More" }));
    assert.ok(page.view.getByRole("button", { name: "Own this pitch?" }));
    assert.equal(page.view.queryByRole("link", { name: "Manage pitch" }), null);

    await page.act(async () => {
      previousPitch.resolve(Response.json(pitch("place-a", "Pitch A")));
      previousOwnership.resolve(Response.json({ verified: true }));
      await Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    assert.ok(page.view.getByRole("heading", { name: "Pitch B" }));
    if (!page.view.queryByRole("button", { name: "Own this pitch?" }))
      page.fireEvent.click(page.view.getByRole("button", { name: "More" }));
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
    if (url.pathname.endsWith("/listing-editor"))
      return Response.json({ code: "PITCH_LISTING_EDIT_FORBIDDEN" }, { status: 403 });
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
  const fetcher = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/public/v1/pitch/place-a")
      return Response.json(pitch("place-a", "Pitch A"));
    if (url.pathname === "/api/public/v1/pitch/place-b")
      return Response.json(pitch("place-b", "Pitch B"));
    if (url.pathname.endsWith("/ownership-status")) return Response.json({ verified: false });
    if (url.pathname.endsWith("/listing-editor"))
      return Response.json({ code: "PITCH_LISTING_EDIT_FORBIDDEN" }, { status: 403 });
    if (url.pathname === "/api/v1/places/place-a/ownership-claims") return claimResponse.promise;
    if (url.pathname.endsWith("/pitch/search"))
      return Response.json({ items: [], nextCursor: null });
    return Response.json({ ok: true });
  }) as typeof fetch;
  const page = await setup(fetcher);

  try {
    await page.view.findByRole("heading", { level: 1, name: "Pitch A" });
    page.fireEvent.click(page.view.getByRole("button", { name: "More" }));
    page.fireEvent.click(page.view.getByRole("button", { name: "Own this pitch?" }));
    const evidence = page.view.getByLabelText("Ownership or management evidence");
    page.fireEvent.change(evidence, { target: { value: "I manage this venue directly" } });
    page.fireEvent.submit(page.view.container.querySelector("dialog form")!);
    page.navigate("place-b");
    await page.view.findByRole("heading", { name: "Pitch B" });
    await page.act(async () => {
      claimResponse.resolve(Response.json({ ok: true }, { status: 201 }));
      await Promise.resolve();
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(page.view.queryByText("Ownership claim submitted for App review."), null);
    if (!page.view.queryByRole("button", { name: "Own this pitch?" }))
      page.fireEvent.click(page.view.getByRole("button", { name: "More" }));
    assert.ok(page.view.getByRole("button", { name: "Own this pitch?" }));
  } finally {
    page.cleanup();
  }
});
