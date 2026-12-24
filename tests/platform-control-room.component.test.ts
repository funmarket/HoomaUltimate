import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import type { MeResponse } from "@hooma/contracts";
import type { GamerDispute } from "@hooma/contracts/gamers";
import type { AdminPlaceReviewQueueItem } from "@hooma/contracts/platform-admin";
import { JSDOM } from "jsdom";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) {
      return { format: "module", source: "export default {};", shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

test("Platform Control Room keeps visible module states independent", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });
  Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });
  Object.defineProperty(globalThis, "FormData", {
    value: dom.window.FormData,
    configurable: true,
  });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, fireEvent, render } = await import("@testing-library/react");
  const { ReviewQueues } = await import("../apps/web/src/admin/ReviewQueues");
  const { AccessManagers } = await import("../apps/web/src/admin/AccessManagers");
  const { ManagedEntities } = await import("../apps/web/src/admin/ManagedEntities");
  const { PlatformSnapshot } = await import("../apps/web/src/admin/AuditArchive");
  const { ControlRoomHome } = await import("../apps/web/src/admin/ControlRoomHome");
  const { controlRoomToolsFor } = await import("../apps/web/src/admin/controlRoomTools");
  const { MemoryRouter } = await import("react-router-dom");

  const placeReview = {
    id: "place-review-1",
    place: {
      name: "Ready Place",
      images: [{ id: "img-1", imageUrl: "https://img.test/a.jpg", sortOrder: 0 }],
      houma: null,
      city: "Tunis",
      address: "1 Test Street",
    },
    applicant: {
      displayName: "Applicant",
      username: "applicant",
    },
  } as AdminPlaceReviewQueueItem;

  try {
    const queueView = render(
      React.createElement(ReviewQueues, {
        queues: {
          places: [placeReview],
          "place-ownership": [],
          "gear-up": [],
          pitch: [],
        },
        queueStates: {
          places: "ready",
          "place-ownership": "error",
          "gear-up": "ready",
          pitch: "loading",
        },
        visibleQueues: ["places", "place-ownership", "gear-up", "pitch"],
        pendingDecision: null,
        onDecision: () => undefined,
      }),
    );

    assert.ok(queueView.getByText("Ready Place"));
    assert.ok(queueView.getByAltText("Ready Place submitted photo"));
    assert.ok(queueView.getByText("This queue is unavailable."));
    assert.ok(queueView.getByText("Loading queue…"));
    assert.equal(queueView.getAllByText("—").length, 2);
    queueView.unmount();

    // A populated Gear Up submission: the API maps the shop review to the shared queue row, the
    // row shows the submitted store, and Approve reports the Place id the decision endpoint needs.
    const { createPlatformAdminApi } = await import("../packages/frontend/src/platform-admin/api");
    const originalFetch = globalThis.fetch;
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify([
          {
            placeId: "gear-place-1",
            status: "PENDING",
            createdAt: "2026-12-12T10:00:00.000Z",
            reviewedAt: null,
            reviewNote: null,
            applicant: { userId: "u1", username: "owner", displayName: "Shop Owner" },
            placeSubmitter: { userId: "u2", username: "first", displayName: "First Submitter" },
            shop: {
              place: {
                id: "gear-place-1",
                images: [],
                name: "Submitted Store",
                city: "Tunis",
                address: "2 Test Street",
                houma: null,
                phone: "+21600000000",
                websiteUrl: null,
              },
              offerTypes: ["OWNER"],
              sports: ["FOOTBALL", "RUNNING"],
              categories: ["JERSEYS_KITS"],
              paymentMethods: ["CASH"],
              verifiedOwner: false,
            },
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      )) as typeof fetch;
    let gearRows;
    try {
      gearRows = await createPlatformAdminApi({ baseUrl: "http://api.test" }).gearUpQueue();
    } finally {
      globalThis.fetch = originalFetch;
    }
    assert.equal(gearRows[0]?.id, "gear-place-1");
    const decisions: string[] = [];
    const gearView = render(
      React.createElement(ReviewQueues, {
        queues: { places: [], "place-ownership": [], "gear-up": gearRows, pitch: [] },
        queueStates: {
          places: "ready",
          "place-ownership": "ready",
          "gear-up": "ready",
          pitch: "ready",
        },
        visibleQueues: ["gear-up"],
        pendingDecision: null,
        onDecision: (queue: string, id: string, decision: string) =>
          decisions.push(`${queue}:${id}:${decision}`),
      }),
    );
    assert.ok(gearView.getByText("Submitted Store"));
    assert.ok(gearView.getByText(/2 sports/));
    fireEvent.click(gearView.getByRole("button", { name: "Approve" }));
    assert.deepEqual(decisions, ["gear-up:gear-place-1:APPROVE"]);
    gearView.unmount();

    const managerView = render(
      React.createElement(AccessManagers, {
        managers: [],
        loadState: "error",
        isSaving: false,
        onSubmit: async () => undefined,
      }),
    );

    assert.ok(managerView.getByText("App Managers are unavailable."));
    assert.ok(managerView.getByText("—"));
    assert.equal(managerView.queryByText("No App Managers have delegated permissions."), null);
    managerView.rerender(
      React.createElement(AccessManagers, {
        managers: [],
        loadState: "ready",
        isSaving: false,
        onSubmit: async () => undefined,
      }),
    );
    assert.ok(managerView.getByText("No App Managers have delegated permissions."));
    managerView.unmount();

    const entityView = render(
      React.createElement(ManagedEntities, {
        communities: [],
        teams: [],
        communitiesState: "loading",
        teamsState: "error",
      }),
    );

    assert.ok(entityView.getByText("Loading active HOOMAs…"));
    assert.ok(entityView.getByText("Active Teams are unavailable."));
    assert.equal(entityView.getAllByText("—").length, 2);
    assert.equal(entityView.queryByText("No active HOOMAs."), null);
    assert.equal(entityView.queryByText("No active Teams."), null);
    entityView.rerender(
      React.createElement(ManagedEntities, {
        communities: [],
        teams: [],
        communitiesState: "ready",
        teamsState: "ready",
      }),
    );
    assert.ok(entityView.getByText("No active HOOMAs."));
    assert.ok(entityView.getByText("No active Teams."));
    entityView.unmount();

    const snapshotView = render(
      React.createElement(PlatformSnapshot, { overview: null, loadState: "loading" }),
    );
    assert.ok(snapshotView.getByText("Loading platform totals…"));
    snapshotView.rerender(
      React.createElement(PlatformSnapshot, { overview: null, loadState: "error" }),
    );
    assert.ok(snapshotView.getByText("Platform totals are unavailable."));
    snapshotView.unmount();

    // An unavailable or still-loading count never reads as a real zero on the launcher.
    const home = (states: {
      places: "loading" | "ready" | "error";
      pitch: "loading" | "ready" | "error";
    }) =>
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(ControlRoomHome, {
          roleLabel: "PLATFORM ADMIN",
          authority: "Owner authority",
          tools: controlRoomToolsFor({ isPlatformOwner: true, managerCapabilities: [] }),
          attentionItems: [
            {
              label: "Place reviews",
              count: 0,
              state: states.places,
              path: "reviews/places",
              toolId: "reviews",
            },
            {
              label: "Pitch reviews",
              count: 2,
              state: states.pitch,
              path: "reviews/pitch",
              toolId: "reviews",
            },
          ],
        }),
      );
    const homeView = render(home({ places: "error", pitch: "loading" }));
    const unavailable = homeView.getByRole("link", { name: /Place reviews/ });
    assert.equal(unavailable.getAttribute("href"), "/admin/reviews/places");
    assert.match(unavailable.textContent ?? "", /Unavailable/);
    assert.doesNotMatch(unavailable.textContent ?? "", /0/);
    assert.match(
      homeView.getByRole("link", { name: /^Reviews/ }).textContent ?? "",
      /Count unavailable/,
    );
    homeView.rerender(home({ places: "ready", pitch: "ready" }));
    const pitch = homeView.getByRole("link", { name: /Pitch reviews/ });
    assert.equal(pitch.getAttribute("href"), "/admin/reviews/pitch");
    assert.match(pitch.textContent ?? "", /2/);
    assert.equal(homeView.queryByRole("link", { name: /Place reviews/ }), null);
    assert.match(homeView.getByRole("link", { name: /^Reviews/ }).textContent ?? "", /2 waiting/);
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("Platform Control Room refreshes only the resource changed by an admin write", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });
  Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });
  Object.defineProperty(globalThis, "FormData", {
    value: dom.window.FormData,
    configurable: true,
  });
  Object.defineProperty(dom.window, "prompt", {
    value: () => "Reviewed",
    configurable: true,
  });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AdminApp } = await import("../apps/web/src/admin/AdminApp");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");

  const originalFetch = globalThis.fetch;
  const requestCounts = new Map<string, number>();
  let resolveManagerWrite!: (response: Response) => void;
  let resolvePlaceDecision!: (response: Response) => void;
  const managerWrite = new Promise<Response>((resolve) => {
    resolveManagerWrite = resolve;
  });
  const placeDecision = new Promise<Response>((resolve) => {
    resolvePlaceDecision = resolve;
  });
  const placeReview = {
    id: "place-review-1",
    place: {
      images: [],
      name: "Ready Place",
      houma: null,
      city: "Tunis",
      address: "1 Test Street",
    },
    applicant: {
      displayName: "Applicant",
      username: "applicant",
    },
  } as AdminPlaceReviewQueueItem;
  const secondPlaceReview = {
    ...placeReview,
    id: "place-review-2",
    place: { ...placeReview.place, name: "Second Place" },
  } as AdminPlaceReviewQueueItem;

  function json(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "content-type": "application/json" },
    });
  }

  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const key = `${method} ${url.pathname}${url.search}`;
    requestCounts.set(key, (requestCounts.get(key) ?? 0) + 1);

    if (method === "GET" && url.pathname === "/api/v1/admin/access") {
      return json({ isPlatformOwner: true, managerCapabilities: [] });
    }
    if (method === "GET" && url.pathname === "/api/v1/admin/overview") {
      return json({ users: 1, activePlatformAdmins: 1, activeAppManagers: 0, auditEntries: 0 });
    }
    if (method === "GET" && url.pathname === "/api/v1/admin/audit") {
      return json({ items: [], nextCursor: null });
    }
    if (method === "GET" && url.pathname === "/api/v1/admin/issues") return json([]);
    if (method === "GET" && url.pathname === "/api/v1/admin/managers") return json([]);
    if (method === "PUT" && url.pathname === "/api/v1/admin/managers/manager") {
      return managerWrite;
    }
    if (method === "GET" && url.pathname === "/api/v1/admin/queues/places") {
      return json([placeReview, secondPlaceReview]);
    }
    if (
      method === "POST" &&
      url.pathname === "/api/v1/admin/queues/places/place-review-1/decision"
    ) {
      return placeDecision;
    }
    if (method === "GET" && url.pathname === "/api/v1/admin/queues/place-ownership") {
      return json([]);
    }
    if (method === "GET" && url.pathname === "/api/v1/admin/queues/gear-up") return json([]);
    if (method === "GET" && url.pathname === "/api/v1/admin/queues/pitch") return json([]);
    if (method === "GET" && url.pathname === "/api/v1/admin/queues/gamer-disputes") {
      return json({ items: [] });
    }
    if (method === "GET" && url.pathname === "/api/public/v1/communities") {
      return json({ items: [], nextCursor: null });
    }
    if (method === "GET" && url.pathname === "/api/public/v1/teams") {
      return json({ items: [], nextCursor: null });
    }
    return json({ error: { message: `Unexpected request: ${key}` } }, 500);
  };

  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(
          MemoryRouter,
          { initialEntries: ["/admin"] },
          React.createElement(
            Routes,
            null,
            React.createElement(Route, {
              path: "/admin/*",
              element: React.createElement(AdminApp),
            }),
          ),
        ),
      ),
    );

    // The launcher shows only what helps decide where to tap: the queue counts are read, while
    // totals, audit, App Managers and Communities/Teams wait for their workspace.
    await waitFor(() =>
      assert.match(view.getByRole("link", { name: /Place reviews/ }).textContent ?? "", /2/),
    );
    assert.equal(view.queryByText("Ready Place"), null);
    assert.equal(requestCounts.get("GET /api/v1/admin/overview"), undefined);
    assert.equal(requestCounts.get("GET /api/v1/admin/audit?limit=100"), undefined);
    assert.equal(requestCounts.get("GET /api/v1/admin/managers"), undefined);
    assert.equal(requestCounts.get("GET /api/public/v1/communities"), undefined);

    fireEvent.click(view.getByRole("link", { name: /^Access/ }));
    await waitFor(() => assert.ok(view.getByText("No App Managers have delegated permissions.")));
    assert.equal(requestCounts.get("GET /api/v1/admin/managers"), 1);

    const initialGetCounts = new Map([...requestCounts].filter(([key]) => key.startsWith("GET ")));

    fireEvent.change(view.getByPlaceholderText("HOOMA username"), {
      target: { value: "manager" },
    });
    fireEvent.click(view.getByLabelText(/Pitch Review/));
    const managerButton = view.getByRole("button", { name: "Save App Manager permissions" });
    fireEvent.click(managerButton);
    fireEvent.click(managerButton);

    assert.equal(requestCounts.get("PUT /api/v1/admin/managers/manager"), 1);
    await waitFor(() => assert.equal(managerButton.hasAttribute("disabled"), true));
    resolveManagerWrite(json({ ok: true }));

    await waitFor(() => assert.ok(view.getByText("App Manager permissions saved.")));
    await waitFor(() => assert.equal(requestCounts.get("GET /api/v1/admin/managers"), 2));
    for (const [key, count] of initialGetCounts) {
      if (key !== "GET /api/v1/admin/managers" && !key.startsWith("GET /api/v1/admin/issues")) {
        assert.equal(requestCounts.get(key), count, key);
      }
    }
    // Audit was never opened, so a write does not fetch it in the background.
    assert.equal(requestCounts.get("GET /api/v1/admin/overview"), undefined);
    assert.equal(requestCounts.get("GET /api/v1/admin/audit?limit=100"), undefined);

    // Back returns to the launcher (and clears that tool's feedback); Reviews opens a queue.
    fireEvent.click(view.getByRole("button", { name: "Control Room" }));
    await waitFor(() => assert.ok(view.getByRole("heading", { name: "Platform Control Room" })));
    assert.equal(view.queryByText("App Manager permissions saved."), null);
    fireEvent.click(view.getByRole("link", { name: /^Reviews/ }));
    await waitFor(() => assert.ok(view.getByText("Ready Place")));
    assert.ok(view.getByRole("link", { name: /Places/, current: "page" }));

    const beforeDecision = new Map(requestCounts);
    const [approveButton, secondApproveButton] = view.getAllByRole("button", { name: "Approve" });
    fireEvent.click(approveButton);
    fireEvent.click(approveButton);
    fireEvent.click(secondApproveButton);

    assert.equal(requestCounts.get("POST /api/v1/admin/queues/places/place-review-1/decision"), 1);
    assert.equal(
      requestCounts.get("POST /api/v1/admin/queues/places/place-review-2/decision"),
      undefined,
    );
    await waitFor(() => assert.equal(approveButton.hasAttribute("disabled"), true));
    await waitFor(() => assert.equal(secondApproveButton.hasAttribute("disabled"), true));
    resolvePlaceDecision(json({ ok: true }));

    await waitFor(() => assert.ok(view.getByText("Decision saved and audited.")));
    await waitFor(() => assert.equal(requestCounts.get("GET /api/v1/admin/queues/places"), 2));
    for (const [key, count] of beforeDecision) {
      if (
        key.startsWith("GET ") &&
        key !== "GET /api/v1/admin/queues/places" &&
        !key.startsWith("GET /api/v1/admin/issues")
      ) {
        assert.equal(requestCounts.get(key), count, key);
      }
    }
    assert.equal(requestCounts.get("GET /api/v1/admin/overview"), undefined);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

test("Gamer disputes distinguish unavailable proof from absent proof", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { GamerDisputeConsole } = await import("../apps/web/src/admin/GamerDisputeConsole");

  const dispute: GamerDispute = {
    id: "match-1",
    challengeId: "challenge-1",
    status: "DISPUTED",
    roomCode: "123456",
    submissionDeadline: null,
    finalChallengerScore: null,
    finalChallengedScore: null,
    winnerSide: null,
    resolution: null,
    resolvedAt: null,
    game: { id: "game-1", slug: "ea-fc", name: "EA FC" },
    challenger: {
      id: "profile-1",
      handle: "challenger-handle",
      presentation: { username: "challenger", displayName: "Challenger", photoUrl: null },
    },
    challenged: {
      id: "profile-2",
      handle: "challenged-handle",
      presentation: { username: "challenged", displayName: "Challenged", photoUrl: null },
    },
    submissions: [
      {
        id: "submission-1",
        side: "CHALLENGER",
        challengerScore: 2,
        challengedScore: 1,
        submittedAt: "2026-09-16T00:00:00.000Z",
      },
    ],
  };

  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname === "/api/v1/admin/queues/gamer-disputes") {
      return new Response(JSON.stringify({ items: [dispute] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.pathname.endsWith("/proof/challenger")) {
      return new Response(null, { status: 503 });
    }
    return new Response(null, { status: 500 });
  };

  const counts: number[] = [];
  const states: string[] = [];
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(GamerDisputeConsole, {
          onCountChange: (count: number) => counts.push(count),
          onQueueStateChange: (state: string) => states.push(state),
        }),
      ),
    );

    await waitFor(() => assert.ok(view.getByText("Challenger proof unavailable")));
    assert.ok(view.getByText("No Challenged player proof submitted"));
    assert.equal(view.queryByText("No Challenger proof submitted"), null);
    assert.equal(counts.at(-1), 1);
    assert.equal(states.at(-1), "ready");
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

test("App Manager capabilities project only their authorized Control Room modules", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });
  Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });
  Object.defineProperty(globalThis, "FormData", {
    value: dom.window.FormData,
    configurable: true,
  });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AdminApp } = await import("../apps/web/src/admin/AdminApp");
  const { MemoryRouter, Route, Routes } = await import("react-router-dom");

  const originalFetch = globalThis.fetch;
  let capability:
    "REVIEW_PITCH_APPLICATIONS" | "VIEW_AUDIT" | "MANAGE_ADMIN_ISSUES" | "MANAGE_USERS" =
    "REVIEW_PITCH_APPLICATIONS";
  let requested: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.startsWith("/api/public/v1/banners/")) {
      const placementId = url.pathname.split("/").at(-1);
      return new Response(JSON.stringify({ placementId, enabled: false, slides: [] }), {
        headers: { "content-type": "application/json" },
      });
    }
    requested.push(url.pathname);
    if (url.pathname === "/api/v1/admin/access") {
      return new Response(
        JSON.stringify({ isPlatformOwner: false, managerCapabilities: [capability] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.pathname === "/api/v1/admin/queues/pitch") {
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.pathname === "/api/v1/admin/overview") {
      return new Response(
        JSON.stringify({
          users: 1,
          activePlatformAdmins: 1,
          activeAppManagers: 1,
          auditEntries: 0,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (url.pathname === "/api/v1/admin/audit") {
      return new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (url.pathname === "/api/v1/admin/issues") {
      return new Response("[]", { status: 200, headers: { "content-type": "application/json" } });
    }
    if (url.pathname === "/api/v1/admin/users") {
      return new Response(
        JSON.stringify([
          {
            userId: "user-1",
            username: "alice",
            displayName: "Alice User",
            photoUrl: null,
            telegramUsername: "alice_tg",
            hasWebCredential: true,
            lastLoginAt: "2026-09-16T10:00:00.000Z",
            activeSessionCount: 1,
            isPlatformAdmin: false,
            managerCapabilities: [],
          },
        ]),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(null, { status: 500 });
  };

  function controlRoom(path = "/admin") {
    return React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(
        MemoryRouter,
        { initialEntries: [path] },
        React.createElement(
          Routes,
          null,
          React.createElement(Route, { path: "/admin/*", element: React.createElement(AdminApp) }),
        ),
      ),
    );
  }
  const toolNames = (view: ReturnType<typeof render>) =>
    view
      .getAllByRole("link")
      .filter((link) => link.classList.contains("admin-tool-card"))
      .map((link) => link.querySelector("strong")?.textContent);

  try {
    const pitchView = render(controlRoom());
    await waitFor(() => assert.ok(pitchView.getByText("Pitch Review")));
    await waitFor(() =>
      assert.match(pitchView.getByRole("link", { name: /^Reviews/ }).textContent ?? "", /Clear/),
    );
    assert.deepEqual(toolNames(pitchView), ["Reviews"]);
    assert.deepEqual(requested.sort(), ["/api/v1/admin/access", "/api/v1/admin/queues/pitch"]);
    fireEvent.click(pitchView.getByRole("link", { name: /^Reviews/ }));
    await waitFor(() => assert.ok(pitchView.getByText("Pitch business applications")));
    assert.equal(pitchView.queryByText("Place submissions"), null);
    // A single authorized queue needs no queue switcher.
    assert.equal(pitchView.queryByRole("navigation", { name: "Review queues" }), null);
    cleanup();

    // A destination outside this manager's authority falls back to the launcher.
    requested = [];
    const deniedView = render(controlRoom("/admin/banners/PLAY_TOP"));
    await waitFor(() =>
      assert.ok(deniedView.getByRole("heading", { name: "Platform Control Room" })),
    );
    assert.equal(deniedView.queryByText("PageBanner placements"), null);
    assert.equal(requested.includes("/api/v1/admin/page-banners"), false);
    cleanup();

    capability = "VIEW_AUDIT";
    requested = [];
    const auditView = render(controlRoom());
    await waitFor(() => assert.ok(auditView.getByRole("link", { name: /^Audit/ })));
    assert.deepEqual(toolNames(auditView), ["Action inbox", "Audit"]);
    await waitFor(() =>
      assert.deepEqual(requested.sort(), ["/api/v1/admin/access", "/api/v1/admin/issues"]),
    );
    fireEvent.click(auditView.getByRole("link", { name: /^Audit/ }));
    await waitFor(() => assert.ok(auditView.getByText("Audit Archive")));
    await waitFor(() => assert.ok(auditView.getByText("Users")));
    assert.deepEqual(requested.sort(), [
      "/api/v1/admin/access",
      "/api/v1/admin/audit",
      "/api/v1/admin/issues",
      "/api/v1/admin/overview",
    ]);
    fireEvent.click(auditView.getByRole("button", { name: "Control Room" }));
    fireEvent.click(await auditView.findByRole("link", { name: /^Action inbox/ }));
    await waitFor(() => assert.ok(auditView.getByText("Admin Action Inbox")));
    assert.ok(auditView.getByText(/Read-only/));
    cleanup();

    capability = "MANAGE_ADMIN_ISSUES";
    requested = [];
    const issuesView = render(controlRoom("/admin#admin-action-inbox"));
    // A saved section anchor from the old single-sheet Control Room opens the same workspace.
    await waitFor(() => assert.ok(issuesView.getByText("Admin Action Inbox")));
    assert.equal(issuesView.queryByText(/Read-only/), null);
    assert.equal(issuesView.queryByText("Audit Archive"), null);
    assert.deepEqual(requested.sort(), ["/api/v1/admin/access", "/api/v1/admin/issues"]);
    cleanup();

    capability = "MANAGE_USERS";
    requested = [];
    const usersView = render(controlRoom());
    await waitFor(() => assert.ok(usersView.getByRole("link", { name: /^People/ })));
    assert.deepEqual(toolNames(usersView), ["People"]);
    // No queue is delegated, so the launcher has no Needs attention area.
    assert.equal(usersView.queryByRole("heading", { name: "Needs attention" }), null);
    fireEvent.click(usersView.getByRole("link", { name: /^People/ }));
    await waitFor(() => assert.ok(usersView.getByText("User security administration")));
    // MANAGE_USERS authorizes search; it must not auto-load the newest accounts on open.
    assert.ok(usersView.getByText("Search for a HOOMA user to review account security."));
    assert.deepEqual(requested.sort(), ["/api/v1/admin/access"]);
    const searchField = usersView.getByPlaceholderText(
      "Search username, email, Telegram ID, or user id",
    );

    // An unusable query issues no request at all.
    fireEvent.change(searchField, { target: { value: "a" } });
    fireEvent.click(usersView.getByRole("button", { name: "Search users" }));
    assert.deepEqual(requested.sort(), ["/api/v1/admin/access"]);

    // An intentional search issues exactly the canonical Identity-owned request.
    fireEvent.change(searchField, { target: { value: "alice" } });
    fireEvent.click(usersView.getByRole("button", { name: "Search users" }));
    await waitFor(() => assert.ok(usersView.getByText("Alice User")));
    assert.deepEqual(requested.sort(), ["/api/v1/admin/access", "/api/v1/admin/users"]);
    assert.equal(
      usersView.queryByText("Search for a HOOMA user to review account security."),
      null,
    );

    // Leaving People and coming back keeps the search and its results in place.
    fireEvent.click(usersView.getByRole("button", { name: "Control Room" }));
    fireEvent.click(await usersView.findByRole("link", { name: /^People/ }));
    await waitFor(() => assert.ok(usersView.getByText("Alice User")));
    assert.equal(
      (
        usersView.getByPlaceholderText(
          "Search username, email, Telegram ID, or user id",
        ) as HTMLInputElement
      ).value,
      "alice",
    );
    assert.deepEqual(requested.sort(), ["/api/v1/admin/access", "/api/v1/admin/users"]);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

test("Access Managers exposes only concrete delegated Control Room capabilities", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, render } = await import("@testing-library/react");
  const { AccessManagers } = await import("../apps/web/src/admin/AccessManagers");

  try {
    const view = render(
      React.createElement(AccessManagers, {
        managers: [
          {
            userId: "manager-1",
            username: "ops",
            displayName: "Ops Manager",
            capabilities: ["MANAGE_ADMIN_ISSUES", "MANAGE_USERS"],
          },
        ],
        loadState: "ready",
        isSaving: false,
        onSubmit: async () => {},
      }),
    );

    assert.ok(view.getAllByText("Admin Issues").length);
    assert.ok(view.getByText("Resolve and dismiss existing operational admin issues."));
    assert.ok(view.getAllByText("User Security").length);
    assert.ok(view.getByText("Search safe user identity details and revoke active web sessions."));
    assert.equal(view.queryByText("Feature Availability"), null);
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("Gamer dispute resolution is guarded and reports successful audited moderation", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });
  Object.defineProperty(globalThis, "Event", { value: dom.window.Event, configurable: true });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { GamerDisputeConsole } = await import("../apps/web/src/admin/GamerDisputeConsole");

  const dispute: GamerDispute = {
    id: "match-2",
    challengeId: "challenge-2",
    status: "DISPUTED",
    roomCode: "654321",
    submissionDeadline: null,
    finalChallengerScore: null,
    finalChallengedScore: null,
    winnerSide: null,
    resolution: null,
    resolvedAt: null,
    game: { id: "game-1", slug: "ea-fc", name: "EA FC" },
    challenger: {
      id: "profile-1",
      handle: "challenger-handle",
      presentation: { username: "challenger", displayName: "Challenger", photoUrl: null },
    },
    challenged: {
      id: "profile-2",
      handle: "challenged-handle",
      presentation: { username: "challenged", displayName: "Challenged", photoUrl: null },
    },
    submissions: [
      {
        id: "submission-1",
        side: "CHALLENGER",
        challengerScore: 2,
        challengedScore: 1,
        submittedAt: "2026-09-16T00:00:00.000Z",
      },
      {
        id: "submission-2",
        side: "CHALLENGED",
        challengerScore: 1,
        challengedScore: 3,
        submittedAt: "2026-09-16T00:01:00.000Z",
      },
    ],
  };

  const secondDispute: GamerDispute = {
    ...dispute,
    id: "match-3",
    challengeId: "challenge-3",
    roomCode: "777777",
  };

  const originalFetch = globalThis.fetch;
  const requestCounts = new Map<string, number>();
  let resolveModeration!: (response: Response) => void;
  let resolveSecondModeration!: (response: Response) => void;
  const moderation = new Promise<Response>((resolve) => {
    resolveModeration = resolve;
  });
  const secondModeration = new Promise<Response>((resolve) => {
    resolveSecondModeration = resolve;
  });
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const key = `${method} ${url.pathname}`;
    requestCounts.set(key, (requestCounts.get(key) ?? 0) + 1);
    if (method === "GET" && url.pathname === "/api/v1/admin/queues/gamer-disputes") {
      return new Response(JSON.stringify({ items: [dispute, secondDispute] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (method === "GET" && url.pathname.includes("/proof/")) {
      return new Response(new Blob(["proof"]), { status: 200 });
    }
    if (
      method === "POST" &&
      url.pathname === "/api/v1/admin/queues/gamer-disputes/match-2/resolve"
    ) {
      return moderation;
    }
    if (
      method === "POST" &&
      url.pathname === "/api/v1/admin/queues/gamer-disputes/match-3/resolve"
    ) {
      return secondModeration;
    }
    return new Response(null, { status: 500 });
  };

  let resolvedCallbacks = 0;
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(GamerDisputeConsole, {
          onResolved: () => {
            resolvedCallbacks += 1;
          },
        }),
      ),
    );

    await waitFor(() => assert.ok(view.getAllByAltText("Challenger submitted match proof").length));
    const [firstNotes, secondNotes] = view.getAllByPlaceholderText(
      "Explain the evidence and final judgment",
    );
    fireEvent.change(firstNotes, {
      target: { value: "Reviewed both score submissions" },
    });
    fireEvent.change(secondNotes, {
      target: { value: "Reviewed second dispute" },
    });
    const [challengerClaim, secondChallengerClaim] = view.getAllByRole("button", {
      name: "Use Challenger Claim",
    });
    const [challengedClaim, secondChallengedClaim] = view.getAllByRole("button", {
      name: "Use Challenged Claim",
    });
    fireEvent.click(challengerClaim);
    fireEvent.click(challengerClaim);
    fireEvent.click(challengedClaim);
    fireEvent.click(secondChallengerClaim);
    fireEvent.click(challengerClaim);

    assert.equal(requestCounts.get("POST /api/v1/admin/queues/gamer-disputes/match-2/resolve"), 1);
    assert.equal(requestCounts.get("POST /api/v1/admin/queues/gamer-disputes/match-3/resolve"), 1);
    await waitFor(() => assert.equal(challengerClaim.hasAttribute("disabled"), true));
    await waitFor(() => assert.equal(challengedClaim.hasAttribute("disabled"), true));
    await waitFor(() => assert.equal(secondChallengerClaim.hasAttribute("disabled"), true));
    await waitFor(() => assert.equal(secondChallengedClaim.hasAttribute("disabled"), true));
    resolveSecondModeration(
      new Response(JSON.stringify({ id: "match-3" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await waitFor(() => assert.equal(resolvedCallbacks, 1));
    assert.equal(challengerClaim.hasAttribute("disabled"), true);
    resolveModeration(
      new Response(JSON.stringify({ id: "match-2" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );
    await waitFor(() => assert.equal(resolvedCallbacks, 2));
    assert.equal(requestCounts.get("GET /api/v1/admin/queues/gamer-disputes"), 3);
  } finally {
    globalThis.fetch = originalFetch;
    cleanup();
    dom.window.close();
  }
});

test("Profile exposes Platform Control Room entry for Platform Admins and delegated App Managers", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, render } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { ProfileContent } = await import("../apps/web/src/profile/ProfilePage");

  const me: MeResponse = {
    id: "user-1",
    presentation: { username: "manager", displayName: "Manager", photoUrl: null, bio: null },
    transports: ["web"],
    platformRoles: [],
    managerCapabilities: ["VIEW_AUDIT"],
    communities: [],
    teams: [],
  };
  const profile = (value: MeResponse) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(ProfileContent, { me: value, profile: null }),
    );

  try {
    const view = render(profile(me));
    const managerLink = view.getByRole("link", { name: "Open Platform Control Room" });
    assert.equal(managerLink.getAttribute("href"), "/admin");
    assert.equal(view.queryByText("Open App Admin"), null);

    view.rerender(profile({ ...me, managerCapabilities: [], platformRoles: [] }));
    assert.equal(view.queryByRole("link", { name: "Open Platform Control Room" }), null);

    view.rerender(profile({ ...me, managerCapabilities: [], platformRoles: ["PLATFORM_ADMIN"] }));
    assert.ok(view.getByRole("link", { name: "Open Platform Control Room" }));
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("Platform Control Room renders operational admin issues separately from audit evidence", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/",
  });

  Object.defineProperty(globalThis, "window", { value: dom.window, configurable: true });
  Object.defineProperty(globalThis, "document", { value: dom.window.document, configurable: true });
  Object.defineProperty(globalThis, "navigator", {
    value: dom.window.navigator,
    configurable: true,
  });
  Object.defineProperty(globalThis, "HTMLElement", {
    value: dom.window.HTMLElement,
    configurable: true,
  });
  Object.defineProperty(globalThis, "Element", { value: dom.window.Element, configurable: true });
  Object.defineProperty(globalThis, "Node", { value: dom.window.Node, configurable: true });

  const React = await import("react");
  Object.defineProperty(globalThis, "React", {
    value: React,
    writable: true,
    configurable: true,
  });
  const { cleanup, render } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("@hooma/frontend");
  const { AdminActionInbox } = await import("../apps/web/src/admin/AdminActionInbox");
  const { AuditArchive, PlatformSnapshot } = await import("../apps/web/src/admin/AuditArchive");

  try {
    const inboxView = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(AdminActionInbox, {
          issues: [
            {
              id: "issue-outbox-failed",
              title: "Outbox delivery failed",
              summary: "A Telegram delivery outbox event failed after retries.",
              severity: "WARNING",
              source: "OUTBOX",
              occurrenceCount: 3,
              entityType: "OutboxEvent",
              entityId: "outbox-1",
              createdAt: "2026-09-16T00:00:00.000Z",
              updatedAt: "2026-09-16T01:00:00.000Z",
            },
          ],
          loadState: "ready",
          canManageIssues: true,
          onIssuesChange: () => undefined,
        }),
      ),
    );
    assert.ok(inboxView.getByText("Admin Action Inbox"));
    assert.ok(inboxView.getByText("Outbox delivery failed"));
    assert.ok(inboxView.getByText(/3 occurrences/));
    // Operational issues are not audit evidence: the inbox never renders the audit archive.
    assert.equal(inboxView.queryByText("Audit Archive"), null);
    inboxView.unmount();

    const auditView = render(
      React.createElement(
        "div",
        null,
        React.createElement(PlatformSnapshot, {
          overview: { users: 4, activePlatformAdmins: 1, activeAppManagers: 1, auditEntries: 7 },
          loadState: "ready",
        }),
        React.createElement(AuditArchive, {
          entries: [
            {
              id: "audit-1",
              actorUserId: "admin-1",
              action: "APP_MANAGER_CAPABILITIES_SET",
              entityType: "User",
              entityId: "manager-1",
              createdAt: "2026-09-16T02:00:00.000Z",
            },
          ],
          loadState: "ready",
          filters: { actor: "", action: "", entityType: "", from: "", to: "" },
          onFilterChange: () => undefined,
        }),
      ),
    );
    assert.ok(auditView.getByText("Current platform totals"));
    assert.ok(auditView.getByText("APP_MANAGER_CAPABILITIES_SET"));
    assert.equal(auditView.queryByText("Admin Action Inbox"), null);
  } finally {
    cleanup();
    dom.window.close();
  }
});

test("Control Room tools derive from one model gated by the current authority", async () => {
  const { controlRoomToolsFor, reviewQueuesFor, LEGACY_SECTION_PATHS } =
    await import("../apps/web/src/admin/controlRoomTools");
  const ids = (isPlatformOwner: boolean, managerCapabilities: readonly string[]) =>
    controlRoomToolsFor({
      isPlatformOwner,
      managerCapabilities: managerCapabilities as never,
    }).map((tool) => tool.id);

  assert.deepEqual(ids(true, []), [
    "inbox",
    "reviews",
    "people",
    "driver-safety",
    "disputes",
    "communities",
    "banners",
    "access",
    "audit",
  ]);
  assert.equal(
    controlRoomToolsFor({ isPlatformOwner: true, managerCapabilities: [] }).find(
      (tool) => tool.id === "driver-safety",
    )?.path,
    "rides/driver-card",
  );
  assert.deepEqual(ids(false, ["MANAGE_USERS"]), ["people"]);
  assert.deepEqual(ids(false, ["REVIEW_PITCH_APPLICATIONS"]), ["reviews"]);
  assert.deepEqual(ids(false, ["VIEW_AUDIT"]), ["inbox", "audit"]);
  assert.deepEqual(ids(false, ["MANAGE_ADMIN_ISSUES"]), ["inbox"]);
  assert.deepEqual(ids(false, []), []);
  assert.deepEqual(reviewQueuesFor({ isPlatformOwner: true, managerCapabilities: [] }), [
    "places",
    "place-ownership",
    "gear-up",
    "pitch",
  ]);
  assert.deepEqual(
    reviewQueuesFor({ isPlatformOwner: false, managerCapabilities: ["REVIEW_PITCH_APPLICATIONS"] }),
    ["pitch"],
  );

  // Every legacy section anchor resolves to an existing tool path.
  const ownerPaths = new Set(
    controlRoomToolsFor({ isPlatformOwner: true, managerCapabilities: [] }).map(
      (tool) => tool.path,
    ),
  );
  for (const [anchor, path] of Object.entries(LEGACY_SECTION_PATHS)) {
    const tool = path.split("/")[0]!;
    assert.ok(path === "" || ownerPaths.has(tool), anchor);
  }
});
