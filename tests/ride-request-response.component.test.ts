import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "content-type": "application/json" } });
const at = "2026-12-01T10:00:00.000Z";
const response = (status: string) => ({
  id: "response-1",
  rideRequestId: "request-1",
  status,
  createdAt: at,
  respondedAt: null,
  meetingPointShared: false,
});

async function setup() {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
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
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const testing = await import("@testing-library/react");
  const { RoutedFrontendProvider } = await import("./helpers/routed-frontend.ts");
  const { RideRequestResponsePanel } =
    await import("../packages/frontend/src/rides/RideRequestResponses");
  const { MyResponseCard } = await import("../packages/frontend/src/rides/mine/HistoryCards");
  const wrap = (child: unknown, initialEntries?: string[]) =>
    React.createElement(
      RoutedFrontendProvider,
      {
        transport: { baseUrl: "http://api.test" },
        ...(initialEntries ? { initialEntries } : {}),
      },
      child as never,
    );
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const wrapMember = (child: import("react").ReactNode, initialEntries?: string[]) =>
    wrap(
      React.createElement(HoomaIdentityScope, { accountId: "test-member" }, child),
      initialEntries,
    );
  return { React, wrap, wrapMember, RideRequestResponsePanel, MyResponseCard, ...testing };
}

type ResponsePanelProps = Parameters<
  Awaited<ReturnType<typeof setup>>["RideRequestResponsePanel"]
>[0];

function withParentRefresh(
  t: Awaited<ReturnType<typeof setup>>,
  props: Omit<ResponsePanelProps, "refreshToken" | "onChanged">,
) {
  function Parent() {
    const [refreshToken, setRefreshToken] = t.React.useState(0);
    return t.React.createElement(t.RideRequestResponsePanel, {
      ...props,
      refreshToken,
      onChanged: () => setRefreshToken((value) => value + 1),
    });
  }
  return t.wrap(t.React.createElement(Parent));
}

test("a driver offers a lift and reads the saved pending response back", async () => {
  const t = await setup();
  const calls: string[] = [];
  let saved = false;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url.replace("http://api.test/api/v1/rides", "")}`);
    if (init?.method === "POST") {
      saved = true;
      return json(response("OFFERED"), 201);
    }
    return json(
      saved
        ? { response: response("OFFERED"), canRespond: false }
        : { response: null, canRespond: true },
    );
  };
  try {
    const view = t.render(
      withParentRefresh(t, { requestId: "request-1", owner: false, canDecide: false }),
    );
    t.fireEvent.click(await view.findByText("Offer a lift"));
    await view.findByText("Pending");
    assert.ok(calls.includes("POST /requests/request-1/responses"));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("the Request owner accepts a responding driver through the existing Request owner endpoint", async () => {
  const t = await setup();
  const calls: string[] = [];
  let accepted = false;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (init?.method === "POST") {
      calls.push(url.replace("http://api.test/api/v1/rides", ""));
      accepted = true;
      return json(response("ACCEPTED"));
    }
    return json({
      items: [
        {
          ...response(accepted ? "ACCEPTED" : "OFFERED"),
          driver: { displayName: "Sami", username: "sami", photoUrl: null },
        },
      ],
    });
  };
  try {
    const view = t.render(
      withParentRefresh(t, { requestId: "request-1", owner: true, canDecide: true }),
    );
    await view.findByText("Sami (@sami)");
    t.fireEvent.click(view.getByText("Accept"));
    await view.findByText("Selected driver");
    assert.equal(Boolean(view.queryByText("Accept")), false);
    assert.deepEqual(calls, ["/requests/request-1/responses/response-1/accept"]);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("a late owner read cannot restore actions after the current read fails", async () => {
  const t = await setup();
  let calls = 0;
  let finishObsolete!: (value: Response) => void;
  const obsolete = new Promise<Response>((resolve) => {
    finishObsolete = resolve;
  });
  const open = json({
    items: [
      {
        ...response("OFFERED"),
        driver: { displayName: "Sami", username: "sami", photoUrl: null },
      },
    ],
  });
  const original = globalThis.fetch;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return open;
    if (calls === 2) return obsolete;
    return json({ error: { message: "Access no longer confirmed" } }, 403);
  };
  const panel = (refreshToken: number) =>
    t.wrap(
      t.React.createElement(t.RideRequestResponsePanel, {
        requestId: "request-1",
        owner: true,
        canDecide: true,
        refreshToken,
        onChanged: () => undefined,
      }),
    );
  try {
    const view = t.render(panel(0));
    await view.findByText("Accept");
    view.rerender(panel(1));
    await t.waitFor(() => assert.equal(calls, 2));
    view.rerender(panel(2));
    await view.findByText("Retry");
    await t.act(async () =>
      finishObsolete(json({ items: [{ ...response("OFFERED"), driver: null }] })),
    );
    assert.equal(Boolean(view.queryByText("Accept")), false);
    assert.equal(Boolean(view.queryByText("Sami (@sami)")), false);
    assert.equal(Boolean(view.queryByText("HOOMA driver")), false);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("My Rides keeps the response outcome separate from the Request state", async () => {
  const t = await setup();
  const request = (status: string, expiresAt: string) => ({
    id: "request-1",
    context: "MATCHDAY",
    status,
    destination: { type: "CUSTOM", label: "Stadium" },
    pickupAreaLabel: "Ariana",
    desiredDepartureAt: at,
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt,
    createdAt: at,
    updatedAt: at,
  });
  const now = Date.parse("2026-12-02T00:00:00.000Z");
  try {
    // A live selection outlasts the original expiry: the driver reopens it from My Rides.
    const selected = t.render(
      t.wrap(
        t.React.createElement(t.MyResponseCard, {
          response: {
            ...response("ACCEPTED"),
            request: request("MATCHED", at),
            detailHref: "/rides/requests/request-1",
          } as never,
          now,
        }),
      ),
    );
    assert.ok(selected.getByText("Accepted"));
    assert.ok(selected.getByText("Request matched"));
    assert.equal(
      selected.container.querySelector("a")?.getAttribute("href"),
      "/rides/requests/request-1",
    );
    t.cleanup();
    // Once the Request has actually expired, history stays visible without a link.
    const expired = t.render(
      t.wrap(
        t.React.createElement(t.MyResponseCard, {
          response: {
            ...response("ACCEPTED"),
            request: request("EXPIRED", at),
            detailHref: null,
          } as never,
          now,
        }),
      ),
    );
    assert.ok(expired.getByText("Accepted"));
    assert.ok(expired.getByText("Request expired"));
    assert.equal(expired.container.querySelector("a"), null);
    t.cleanup();
    const open = t.render(
      t.wrap(
        t.React.createElement(t.MyResponseCard, {
          response: {
            ...response("OFFERED"),
            request: request("OPEN", "2026-12-03T00:00:00.000Z"),
            detailHref: "/rides/requests/request-1",
          } as never,
          now,
        }),
      ),
    );
    assert.ok(open.getByText("Pending"));
    assert.ok(open.getByText("Request open"));
    assert.equal(
      open.container.querySelector("a")?.getAttribute("href"),
      "/rides/requests/request-1",
    );
    t.cleanup();

    // Community history opens only through the server-decided Community context.
    const community = t.render(
      t.wrap(
        t.React.createElement(t.MyResponseCard, {
          response: {
            ...response("OFFERED"),
            request: request("OPEN", "2026-12-03T00:00:00.000Z"),
            detailHref: "/rides/requests/request-1?community=community-1",
          } as never,
          now,
        }),
      ),
    );
    assert.equal(
      community.container.querySelector("a")?.getAttribute("href"),
      "/rides/requests/request-1?community=community-1",
    );
    t.cleanup();

    // No authorized context: the saved response stays visible without a broken link.
    const noContext = t.render(
      t.wrap(
        t.React.createElement(t.MyResponseCard, {
          response: {
            ...response("OFFERED"),
            request: request("OPEN", "2026-12-03T00:00:00.000Z"),
            detailHref: null,
          } as never,
          now,
        }),
      ),
    );
    assert.ok(noContext.getByText("Pending"));
    assert.ok(noContext.getByText("Request open"));
    assert.equal(noContext.container.querySelector("a"), null);
    t.cleanup();

    // The saved direction comes from stored enums, and a pending response on a closed Request says so.
    const closed = t.render(
      t.wrap(
        t.React.createElement(t.MyResponseCard, {
          response: {
            ...response("OFFERED"),
            request: {
              ...request("CANCELLED", "2026-12-03T00:00:00.000Z"),
              matchDayLeg: "TO_GAME",
              endpointPolicy: null,
            },
            detailHref: null,
          } as never,
          now,
        }),
      ),
    );
    assert.ok(closed.getByText("Match Day · Ride to the game"));
    assert.ok(closed.getByText("No decision"));
    assert.ok(closed.getByText("Request cancelled"));
    assert.equal(closed.queryByText(/Pending/) === null, true);
  } finally {
    t.cleanup();
  }
});

test("the owner reads every driver response through the cursor, without duplicates", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  const row = (id: string, status = "OFFERED") => ({
    ...response(status),
    id,
    driver: { displayName: `Driver ${id}`, username: id, photoUrl: null },
  });
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    return url.includes("cursor=response-2")
      ? json({ items: [row("response-2"), row("response-3")], nextCursor: null })
      : json({ items: [row("response-1"), row("response-2")], nextCursor: "response-2" });
  };
  try {
    const view = t.render(
      withParentRefresh(t, { requestId: "request-1", owner: true, canDecide: true }),
    );
    await t.waitFor(() => assert.ok(view.getByText(/Driver response-1/)));
    assert.equal(view.queryByText(/Driver response-3/), null);
    t.fireEvent.click(view.getByText("Show more drivers"));
    await t.waitFor(() => assert.ok(view.getByText(/Driver response-3/)));
    assert.equal(view.getAllByText(/Driver response-2/).length, 1);
    assert.equal(view.queryByText("Show more drivers"), null);
    assert.ok(urls.some((url) => url.includes("cursor=response-2")));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("a refresh keeps the pages the owner loaded and a late page cannot extend a newer view", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  const row = (id: string) => ({
    ...response("OFFERED"),
    id,
    driver: { displayName: `Driver ${id}`, username: id, photoUrl: null },
  });
  let finishLatePage: (value: Response) => void = () => undefined;
  const latePage = new Promise<Response>((resolve) => {
    finishLatePage = resolve;
  });
  const urls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    urls.push(url);
    if (url.includes("cursor=c2")) return latePage;
    if (url.includes("cursor=c1")) return json({ items: [row("r2")], nextCursor: "c2" });
    return json({ items: [row("r1")], nextCursor: "c1" });
  };
  // One provider and one transport for the whole test, as in the app; the parent drives the refresh.
  let refresh: () => void = () => undefined;
  function Parent() {
    const [refreshToken, setRefreshToken] = t.React.useState(0);
    refresh = () => setRefreshToken((value) => value + 1);
    return t.React.createElement(t.RideRequestResponsePanel, {
      requestId: "request-1",
      owner: true,
      canDecide: true,
      refreshToken,
      onChanged: refresh,
    });
  }
  try {
    const view = t.render(t.wrap(t.React.createElement(Parent)));
    await view.findByText(/Driver r1/);
    t.fireEvent.click(view.getByText("Show more drivers"));
    await view.findByText(/Driver r2/);

    // Page three is requested, then the periodic refresh starts before it answers.
    t.fireEvent.click(view.getByText("Show more drivers"));
    await t.waitFor(() => assert.ok(urls.some((url) => url.includes("cursor=c2"))));
    await t.act(async () => refresh());
    await t.waitFor(() => assert.equal(urls.filter((url) => !url.includes("cursor")).length, 2));

    // The refresh re-walks the pages already loaded instead of falling back to page one.
    await view.findByText(/Driver r2/);
    assert.ok(view.getByText(/Driver r1/));

    await t.act(async () => finishLatePage(json({ items: [row("r3")], nextCursor: null })));
    assert.equal(view.queryByText(/Driver r3/), null);
    assert.ok(view.getByText("Show more drivers"));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("the private coordination card opens for the owner and the selected driver only while the selection is live", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  const whistleReads: string[] = [];
  let live = true;
  let direction: { matchDayLeg?: string | null; endpointPolicy?: string | null } = {};
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/whistles/contexts/RIDE_REQUEST_RESPONSE/")) {
      whistleReads.push(url.split("/RIDE_REQUEST_RESPONSE/")[1] ?? "");
      return json({ items: [], remainingToday: 5, resetsAt: at, nextCursor: null });
    }
    if (url.includes("/responses/mine") || url.endsWith("/responses/me")) {
      return json({
        response: response("ACCEPTED"),
        canRespond: false,
        selectionLive: live,
        requestedDepartureAt: live ? "2026-12-09T17:16:00.000Z" : null,
        ...(live ? direction : {}),
      });
    }
    return json({
      items: [
        {
          ...response("ACCEPTED"),
          driver: { displayName: "Sami", username: "sami", photoUrl: null },
        },
      ],
      nextCursor: null,
    });
  };
  try {
    const owner = t.render(
      withParentRefresh(t, {
        requestId: "request-1",
        owner: true,
        canDecide: false,
        selectionLive: true,
        departureAt: at,
        rideLabel: "Match Day · Ride to the game",
      }),
    );
    await owner.findByText("Ride Coordination");
    assert.ok(owner.getByText("Match Day · Ride to the game · Passenger view"));
    assert.ok(owner.getByText("Sami (@sami)", { selector: "dd" }));
    await t.waitFor(() => assert.deepEqual(whistleReads.slice(0, 1), ["response-1"]));
    t.cleanup();

    // A closed Request shows no card to the owner, and no Whistle is requested.
    whistleReads.length = 0;
    const ownerClosed = t.render(
      withParentRefresh(t, {
        requestId: "request-1",
        owner: true,
        canDecide: false,
        selectionLive: false,
      }),
    );
    await ownerClosed.findByText("Selected driver");
    assert.equal(ownerClosed.queryByText("Ride Coordination"), null);
    assert.deepEqual(whistleReads, []);
    t.cleanup();

    // The selected driver reopens it even where the Request itself can no longer be viewed.
    const driver = t.render(
      withParentRefresh(t, {
        requestId: "request-1",
        owner: false,
        closed: true,
        closedNotice: "Closed notice",
        canDecide: false,
      }),
    );
    await driver.findByText("Ride Coordination");
    // A live selection never shows the closed notice beside its own card.
    assert.equal(driver.queryByText("Closed notice"), null);
    // The closed view has no Request to label, and the time comes from the driver's own state read.
    assert.ok(driver.getByText("Ride request · Driver view"));
    assert.ok(driver.getByText("Requested departure"));
    assert.ok(driver.getByText(/Dec (9|10)/));
    t.cleanup();

    // The selected driver's own state names the canonical Request type, for every direction.
    for (const [fields, label] of [
      [{ endpointPolicy: "CURRENT_LOCATION_PICKUP" }, "Pick Me Up · From the passenger"],
      [{ matchDayLeg: "TO_GAME" }, "Match Day · Ride to the game"],
      [{ matchDayLeg: "OFF_GAME" }, "Match Day · Ride from the game"],
      [{ endpointPolicy: "HOOMA_PLACE_DESTINATION" }, "HOOMA Places · Ride to a place"],
      [{ endpointPolicy: "HOOMA_PLACE_PICKUP" }, "HOOMA Places · Pick up from a place"],
    ] as const) {
      direction = fields;
      const labelled = t.render(
        withParentRefresh(t, {
          requestId: "request-1",
          owner: false,
          closed: true,
          canDecide: false,
        }),
      );
      await labelled.findByText("Ride Coordination");
      assert.ok(labelled.getByText(`${label} · Driver view`), label);
      t.cleanup();
    }
    direction = {};

    // Fulfilled, cancelled or expired: the server reports the selection as no longer live.
    live = false;
    whistleReads.length = 0;
    const driverClosed = t.render(
      withParentRefresh(t, {
        requestId: "request-1",
        owner: false,
        closed: true,
        closedNotice: "Closed notice",
        canDecide: false,
      }),
    );
    await driverClosed.findByText("Accepted");
    // Once the selection is no longer live the Request really is closed to this driver.
    assert.ok(driverClosed.getByText("Closed notice"));
    assert.equal(driverClosed.queryByText("Ride Coordination"), null);
    assert.deepEqual(whistleReads, []);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("the owner shares and revokes the pickup from the coordination card and the driver's view follows", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  const calls: string[] = [];
  let shared = false;
  const pickup = { label: "Gate 9", latitude: 36.8, longitude: 10.18 };
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const method = init?.method ?? "GET";
    if (url.includes("/whistles/contexts/RIDE_REQUEST_RESPONSE/"))
      return json({ items: [], remainingToday: 5, resetsAt: at, nextCursor: null });
    if (url.endsWith("/meeting-point-share")) {
      calls.push(method);
      shared = method === "PUT";
      return json({ ...response("ACCEPTED"), meetingPointShared: shared });
    }
    if (url.endsWith("/responses/me"))
      return json({
        response: { ...response("ACCEPTED"), meetingPointShared: shared },
        canRespond: false,
        selectionLive: true,
        requestedDepartureAt: at,
        sharedPickup: shared ? pickup : null,
      });
    return json({
      items: [
        {
          ...response("ACCEPTED"),
          meetingPointShared: shared,
          driver: { displayName: "Sami", username: "sami", photoUrl: null },
        },
      ],
      nextCursor: null,
    });
  };
  try {
    // Accepting is not consent: the owner is offered the explicit share, nothing is shared yet.
    const owner = t.render(
      withParentRefresh(t, {
        requestId: "request-1",
        owner: true,
        canDecide: false,
        selectionLive: true,
        departureAt: at,
      }),
    );
    t.fireEvent.click(await owner.findByText("Share my pickup with this driver"));
    t.fireEvent.click(await owner.findByText("Stop sharing my pickup"));
    await owner.findByText("Share my pickup with this driver");
    assert.deepEqual(calls, ["PUT", "DELETE"]);
    t.cleanup();

    // The driver sees "not shared" until the owner shares; a revoke is read back as no pickup.
    shared = false;
    const driver = t.render(
      withParentRefresh(t, {
        requestId: "request-1",
        owner: false,
        closed: false,
        canDecide: false,
      }),
    );
    await driver.findByText(/has not shared the pickup yet/);
    assert.equal(driver.queryByText("Gate 9"), null);
    t.cleanup();

    shared = true;
    const driverShared = t.render(
      withParentRefresh(t, { requestId: "request-1", owner: false, canDecide: false }),
    );
    await driverShared.findByText("Gate 9");
    t.cleanup();
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("a pickup shown in the mounted driver view clears on revocation and on a failed refresh", async () => {
  const t = await setup();
  const original = globalThis.fetch;
  const pickup = { label: "Gate 9", latitude: 36.8, longitude: 10.18 };
  let mode: "shared" | "revoked" | "failed" | "pending" = "shared";
  let release: (() => void) | null = null;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/whistles/contexts/RIDE_REQUEST_RESPONSE/"))
      return json({ items: [], remainingToday: 5, resetsAt: at, nextCursor: null });
    if (mode === "failed") return json({ error: { code: "FORBIDDEN" } }, 403);
    if (mode === "pending") await new Promise<void>((resolve) => (release = resolve));
    const shared = mode === "shared" || mode === "pending";
    return json({
      response: { ...response("ACCEPTED"), meetingPointShared: shared },
      canRespond: false,
      selectionLive: true,
      requestedDepartureAt: at,
      sharedPickup: shared ? pickup : null,
    });
  };
  try {
    let refresh = () => {};
    function Parent() {
      const [token, setToken] = t.React.useState(0);
      refresh = () => setToken((value) => value + 1);
      return t.React.createElement(t.RideRequestResponsePanel, {
        requestId: "request-1",
        owner: false,
        canDecide: false,
        refreshToken: token,
        onChanged: refresh,
      });
    }
    const view = t.render(t.wrap(t.React.createElement(Parent)));
    await view.findByText("Gate 9");

    // The canonical lifecycle refresh re-reads authorization: the pickup leaves the screen at once
    // while the read is pending, and is not restored when the read confirms the revocation.
    mode = "pending";
    t.act(() => refresh());
    await t.waitFor(() => assert.equal(view.queryByText("Gate 9"), null));
    mode = "revoked";
    release?.();
    await view.findByText(/has not shared the pickup yet/);
    assert.equal(view.queryByText("Gate 9"), null);

    // Shared again, then a failed refresh in the same mounted view leaves no pickup behind.
    mode = "shared";
    t.act(() => refresh());
    await view.findByText("Gate 9");
    mode = "failed";
    t.act(() => refresh());
    await view.findByRole("alert");
    assert.equal(view.queryByText("Gate 9"), null);
    assert.equal(view.queryByText("Ride Coordination"), null);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

const communityItem = (extra: Record<string, unknown> = {}) => ({
  id: "request-1",
  context: "GENERAL",
  status: "OPEN",
  destination: { type: "MANUAL", label: "Sousse" },
  pickupAreaLabel: "Current location",
  desiredDepartureAt: "2099-12-01T10:00:00.000Z",
  passengerCount: 1,
  compensationTerms: { type: "FREE" },
  note: "Hi",
  matchDayLeg: null,
  endpointPolicy: "CURRENT_LOCATION_PICKUP",
  expiresAt: "2099-12-02T10:00:00.000Z",
  createdAt: at,
  updatedAt: at,
  href: "/rides/requests/request-1",
  ...extra,
});

/** Opens the destination reached by an Open Ride card in the member community. */
async function openCommunityRide({
  owner = false,
  ordinary = false,
  denied = false,
  beforeAccept,
}: {
  owner?: boolean;
  ordinary?: boolean;
  denied?: boolean;
  beforeAccept?: () => Promise<void>;
} = {}) {
  const t = await setup();
  const { RideRequestDetailPage } =
    await import("../packages/frontend/src/rides/RideRequestDetailPage");
  const calls: string[] = [];
  const original = globalThis.fetch;
  let accepted = false;
  let offered = false;
  const facts = () =>
    communityItem({
      destination: { type: "CUSTOM", label: "Sousse" },
      status: accepted ? "MATCHED" : "OPEN",
      ...(ordinary ? { endpointPolicy: null } : {}),
    });
  globalThis.fetch = async (input, init) => {
    const path = new URL(String(input)).pathname;
    calls.push(`${init?.method ?? "GET"} ${path}`);
    if (path.includes("/whistles/contexts/"))
      return json({ items: [], remainingToday: 5, resetsAt: at, nextCursor: null });
    if (path.endsWith("/interaction"))
      return json({
        requestId: "request-1",
        requester: { displayName: "Maya", username: "maya", photoUrl: null },
        canWhistle: !owner,
        isRequester: owner,
      });
    if (path.endsWith("/manage"))
      return owner
        ? json({
            ...facts(),
            requesterUserId: "test-member",
            audience: { scope: "GLOBAL" },
            pickupPlaceId: null,
            pickupEventId: null,
          })
        : json({ error: { code: "RIDE_REQUEST_MANAGE_FORBIDDEN" } }, 403);
    if (path.includes("/rides/communities/"))
      return denied
        ? json({ error: { code: "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN" } }, 403)
        : json(facts());
    if (path.endsWith("/accept")) {
      await beforeAccept?.();
      accepted = true;
      return json(response("ACCEPTED"));
    }
    if (path.endsWith("/responses/me"))
      return json({
        response: offered ? response("OFFERED") : null,
        canRespond: !offered && !denied && !ordinary,
      });
    if (path.endsWith("/responses") && init?.method === "POST") {
      offered = true;
      return json(response("OFFERED"), 201);
    }
    if (path.endsWith("/responses"))
      return json({
        items: owner
          ? [
              {
                ...response(accepted ? "ACCEPTED" : "OFFERED"),
                driver: { displayName: "Sami", username: "sami", photoUrl: null },
              },
            ]
          : [],
        nextCursor: null,
      });
    throw new Error(`Unexpected fixture route: ${path}`);
  };
  const view = t.render(
    t.wrapMember(t.React.createElement(RideRequestDetailPage, { requestId: "request-1" }), [
      "/rides/requests/request-1?community=community-1",
    ]),
  );
  return {
    t,
    view,
    calls,
    done: () => {
      t.cleanup();
      globalThis.fetch = original;
    },
  };
}

test("an eligible member opens the exact scoped Ride detail and offers a lift through its existing owner", async () => {
  const card = await openCommunityRide();
  try {
    await card.view.findByRole("heading", { name: "Sousse" });
    card.t.fireEvent.click(await card.view.findByText("Offer a lift"));
    await card.view.findByText("Pending");
    assert.ok(card.calls.includes("POST /api/v1/rides/requests/request-1/responses"));
    assert.ok(
      card.calls.includes(
        "GET /api/v1/rides/communities/community-1/requests/request-1/interaction",
      ),
    );
    await card.t.waitFor(() =>
      assert.ok(card.calls.includes("GET /api/v1/whistles/contexts/RIDE/request-1")),
    );
    assert.equal(card.view.getAllByText("Hi").length, 1);
    assert.ok(!card.view.queryByText(/Request ID|Private pickup/));
    assert.ok(!card.calls.some((call) => call.includes("meeting-point")));
  } finally {
    card.done();
  }
});

test("the owner manages driver responses through the existing Ride detail owner read", async () => {
  const card = await openCommunityRide({ owner: true });
  try {
    await card.view.findByText("Sami (@sami)");
    assert.ok(card.view.getByText("Edit request"));
    assert.ok(card.calls.includes("GET /api/v1/rides/requests/request-1/manage"));
    assert.ok(card.calls.includes("GET /api/v1/rides/requests/request-1/responses"));
    assert.ok(!card.calls.includes("GET /api/v1/rides/requests/request-1/responses/me"));
    assert.ok(!card.view.queryByText("Offer a lift"));
  } finally {
    card.done();
  }
});

test("ordinary and denied scoped Ride details expose no driver response actions", async () => {
  for (const options of [{ ordinary: true }, { denied: true }]) {
    const card = await openCommunityRide(options);
    try {
      if (options.denied)
        await card.view.findByText("This Ride request is no longer open to view.");
      else await card.view.findByRole("heading", { name: "Sousse" });
      assert.ok(!card.view.queryByText("Offer a lift"));
      assert.ok(!card.view.queryByText("Edit request"));
      if (options.denied) assert.ok(!card.calls.some((call) => /interaction|whistles/.test(call)));
    } finally {
      card.done();
    }
  }
});

test("an accepted driver opens the Ride from the owner's response row, only once selected", async () => {
  const t = await setup();
  let accepted = false;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    if (init?.method === "POST") {
      accepted = true;
      return json(response("ACCEPTED"));
    }
    return json({
      items: [
        {
          ...response(accepted ? "ACCEPTED" : "OFFERED"),
          driver: { displayName: "Sami", username: "sami", photoUrl: null },
        },
      ],
    });
  };
  try {
    const view = t.render(
      withParentRefresh(t, {
        requestId: "request-1",
        owner: true,
        canDecide: true,
        openRideHref: "/rides/requests/request-1?community=community-1",
      }),
    );
    await view.findByText("Sami (@sami)");
    assert.equal(view.queryByText("Open Ride"), null);
    t.fireEvent.click(view.getByText("Accept"));
    const link = await view.findByText("Open Ride");
    assert.equal(link.getAttribute("href"), "/rides/requests/request-1?community=community-1");
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

const activeRequest = (id: string, label: string) => ({
  id,
  context: "GENERAL",
  status: "MATCHED",
  destination: { type: "CUSTOM", label },
  pickupAreaLabel: "Ariana",
  desiredDepartureAt: at,
  passengerCount: 1,
  compensationTerms: { type: "FREE" },
  note: null,
  expiresAt: at,
  createdAt: at,
  updatedAt: at,
  requesterUserId: "requester-1",
  audience: { scope: "GLOBAL" },
  matchDayLeg: "TO_GAME",
  endpointPolicy: null,
});

/** The existing My Rides reads, answering the active selection with the viewer's own live Rides. */
function activeRideTransport(options: { passenger: boolean; driver: boolean }, calls: string[]) {
  return async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url.replace("http://api.test/api/v1", ""));
    if (url.includes("/api/public/v1/banners/")) return json({ error: { message: "off" } }, 404);
    const active = url.includes("selection=active");
    if (url.includes("/rides/mine/responses?"))
      return json({
        items:
          active && options.driver
            ? [
                {
                  ...response("ACCEPTED"),
                  request: activeRequest("request-driver", "Stade Olympique"),
                  detailHref: "/rides/requests/request-driver",
                },
              ]
            : [],
        nextCursor: null,
      });
    if (url.includes("/rides/mine?"))
      return json({
        offers: { items: [], nextCursor: null },
        requests: {
          items: active && options.passenger ? [activeRequest("request-own", "Tunis Airport")] : [],
          nextCursor: null,
        },
        participations: { items: [], nextCursor: null },
      });
    if (url.includes("/rides/communities/")) return json({ items: [], nextCursor: null });
    throw new Error(`Unexpected request: ${url}`);
  };
}

async function activeRideProbe(t: Awaited<ReturnType<typeof setup>>) {
  const { useActiveRides } = await import("../packages/frontend/src/rides/useActiveRides");
  const { ActiveRideCard } = await import("../packages/frontend/src/rides/mine/ActiveRideCard");
  return function ActiveRideProbe() {
    const { rides } = useActiveRides();
    return t.React.createElement(
      t.React.Fragment,
      null,
      ...rides.map((ride) =>
        t.React.createElement(ActiveRideCard, {
          key: ride.requestId,
          ride,
          now: Date.parse(at) - 1,
          busy: false,
          onLifecycle: () => undefined,
        }),
      ),
    );
  };
}

test("the Active Rides hook reads only the viewer's own live accepted Rides", async () => {
  const t = await setup();
  const ActiveRideProbe = await activeRideProbe(t);
  const original = globalThis.fetch;
  const calls: string[] = [];
  try {
    globalThis.fetch = activeRideTransport({ passenger: true, driver: true }, calls);
    const view = t.render(t.wrapMember(t.React.createElement(ActiveRideProbe)));
    await view.findByText("Tunis Airport");
    await view.findByText("Stade Olympique");
    const links = view
      .getAllByText("View Ride")
      .map((link) => link.closest("a")?.getAttribute("href"));
    assert.deepEqual(links.sort(), [
      "/rides/requests/request-driver",
      "/rides/requests/request-own",
    ]);
    assert.ok(view.getByText("Joining a Ride (Passenger)"));
    assert.ok(view.getByText("Your Ride (Driver)"));
    // Messages open the Ride at its private chat, for both roles.
    for (const [label, href] of [
      ["Message Driver", "/rides/requests/request-own#ride-chat"],
      ["Message Rider", "/rides/requests/request-driver#ride-chat"],
    ])
      assert.equal(view.getByText(label!).closest("a")?.getAttribute("href"), href);
    assert.ok(view.getByText("Add to Calendar"));
    // Both entries come from the existing My Rides reads with the active selection, never the public feed.
    assert.ok(
      calls.some((call) => call.startsWith("/rides/mine?") && call.includes("selection=active")),
    );
    assert.ok(
      calls.some(
        (call) => call.startsWith("/rides/mine/responses?") && call.includes("selection=active"),
      ),
    );
    t.cleanup();

    // A member who is neither the passenger nor the selected driver (for example a rejected driver)
    // gets empty selections from the server, so no row and no private link is rendered.
    const emptyCalls: string[] = [];
    globalThis.fetch = activeRideTransport({ passenger: false, driver: false }, emptyCalls);
    const unrelated = t.render(t.wrapMember(t.React.createElement(ActiveRideProbe)));
    await t.waitFor(() => assert.equal(emptyCalls.length, 2));
    assert.equal(unrelated.queryByText("View Ride"), null);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("My Rides opens on Active Rides, shows each once and keeps every history record", async () => {
  const t = await setup();
  const { RideMinePage } = await import("../packages/frontend/src/rides/RideMinePage");
  const original = globalThis.fetch;
  try {
    const transport = activeRideTransport({ passenger: true, driver: true }, []);
    const history = {
      offers: { items: [], nextCursor: null },
      requests: {
        items: [
          activeRequest("request-own", "Tunis Airport"),
          { ...activeRequest("request-old", "Carthage"), status: "COMPLETED" },
        ],
        nextCursor: "more-requests",
      },
      participations: { items: [], nextCursor: null },
    };
    globalThis.fetch = async (input) => {
      const url = String(input);
      // The page's own (unfiltered) reads include the live Ride among older history.
      if (url.includes("/rides/mine?") && !url.includes("selection=active")) return json(history);
      return transport(input);
    };
    const view = t.render(t.wrap(t.React.createElement(RideMinePage)));
    await view.findAllByText("Ride to Tunis Airport");
    const tabs = view.getAllByRole("tab");
    assert.deepEqual(
      tabs.map((tab) => tab.textContent),
      ["Active Rides", "My Offers", "My Requests", "My Responses", "My Trips"],
    );
    assert.deepEqual(
      tabs.map((tab) => tab.getAttribute("aria-selected")),
      ["true", "false", "false", "false", "false"],
    );
    assert.equal(view.getAllByText("View Ride").length, 2);
    assert.ok(view.getByText("Cancel request"));
    assert.ok(view.getByText("Mark fulfilled"));

    // Another section shows only its records; the live Ride is not repeated, history is kept.
    t.fireEvent.click(view.getByRole("tab", { name: /My Requests/ }));
    await view.findByText("Carthage");
    assert.equal(view.queryByText("Tunis Airport"), null);
    assert.equal(view.container.querySelector(".ride-mine-panel__count")?.textContent, "1+");
    assert.equal(view.queryByText("No Ride offers yet."), null);
    t.fireEvent.click(view.getByRole("tab", { name: /My Trips/ }));
    await view.findByText("No passenger trips yet.");
    assert.equal(view.queryByText("Carthage"), null);
    t.fireEvent.click(view.getByRole("tab", { name: "My Offers" }));
    await view.findByText("No Ride offers yet.");
    t.fireEvent.click(view.getByRole("tab", { name: "My Responses" }));
    await view.findByText("Your current Ride is in Active Rides.");
    t.fireEvent.click(view.getByRole("tab", { name: "Active Rides" }));
    await view.findByText("Tunis Airport");
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("Active Rides load every page and clear when authorization is lost", async () => {
  const t = await setup();
  const ActiveRideProbe = await activeRideProbe(t);
  Object.defineProperty(globalThis.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const original = globalThis.fetch;
  let denied = false;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.pathname.includes("/rides/communities/")) return json({ items: [], nextCursor: null });
    if (url.searchParams.get("selection") !== "active") throw new Error(`Unexpected ${url}`);
    if (denied) return json({ error: { code: "UNAUTHENTICATED" } }, 401);
    if (url.pathname.endsWith("/mine/responses")) return json({ items: [], nextCursor: null });
    // The first page has more: the canonical page loader follows its cursor instead of stopping at 50.
    const second = url.searchParams.get("requestCursor") === "page-2";
    return json({
      offers: { items: [], nextCursor: null },
      requests: {
        items: [activeRequest(second ? "request-b" : "request-a", second ? "Second" : "First")],
        nextCursor: second ? null : "page-2",
      },
      participations: { items: [], nextCursor: null },
    });
  };
  try {
    const view = t.render(t.wrapMember(t.React.createElement(ActiveRideProbe)));
    await view.findByText("First");
    await view.findByText("Second");
    denied = true;
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
    await t.waitFor(() => assert.equal(view.queryByText("View Ride"), null));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("accepting a driver keeps the owner on the authorized Ride while the public card is retired", async () => {
  const card = await openCommunityRide({ owner: true });
  try {
    card.t.fireEvent.click(await card.view.findByText("Accept"));
    await card.view.findByText("Matched");
    assert.ok(card.view.getByRole("heading", { name: "Sousse" }));
    assert.ok(card.view.getByRole("link", { name: "My Rides" }));
    assert.ok(card.view.getByText("Mark fulfilled"));
    await card.t.waitFor(() =>
      assert.ok(
        card.calls.includes("GET /api/v1/whistles/contexts/RIDE_REQUEST_RESPONSE/response-1"),
      ),
    );
  } finally {
    card.done();
  }
});

test("the owner retains access to the Ride while driver acceptance is in flight", async () => {
  let finish!: () => void;
  const holdAcceptance = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const card = await openCommunityRide({ owner: true, beforeAccept: () => holdAcceptance });
  try {
    card.t.fireEvent.click(await card.view.findByText("Accept"));
    assert.ok(card.view.getByRole("heading", { name: "Sousse" }));
    assert.ok(card.view.getByRole("link", { name: "My Rides" }));
    finish();
    await card.view.findByText("Matched");
    assert.ok(card.view.getByRole("heading", { name: "Sousse" }));
  } finally {
    finish();
    card.done();
  }
});

test("a changed or signed-out account never sees the previous account's Active Rides", async () => {
  const t = await setup();
  const ActiveRideProbe = await activeRideProbe(t);
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const original = globalThis.fetch;
  let account = "account-a";
  let releaseB: () => void = () => undefined;
  const gateB = new Promise<void>((resolve) => (releaseB = resolve));
  const activeCalls: string[] = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.includes("/rides/communities/")) return json({ items: [], nextCursor: null });
    activeCalls.push(`${account}:${url}`);
    if (account === "account-b") await gateB;
    if (url.includes("/mine/responses?")) return json({ items: [], nextCursor: null });
    return json({
      offers: { items: [], nextCursor: null },
      requests: {
        items: [
          account === "account-a"
            ? activeRequest("request-a", "Account A Destination")
            : activeRequest("request-b", "Account B Destination"),
        ],
        nextCursor: null,
      },
      participations: { items: [], nextCursor: null },
    });
  };
  const section = (accountId: string | null) =>
    t.wrap(
      t.React.createElement(
        HoomaIdentityScope,
        { accountId },
        t.React.createElement(ActiveRideProbe),
      ),
    );
  try {
    const view = t.render(section("account-a"));
    await view.findByText("Account A Destination");

    // The account changes: account A's Ride is gone in the very render that exposes the new identity,
    // before any read for account B has completed.
    account = "account-b";
    view.rerender(section("account-b"));
    assert.ok(!view.queryByText("Account A Destination"));
    assert.ok(!view.queryByText("Account B Destination"));
    releaseB();
    await view.findByText("Account B Destination");

    // Signing out drops the list immediately and makes no further active read.
    const readsBeforeSignOut = activeCalls.length;
    view.rerender(section(null));
    assert.ok(!view.queryByText("Account B Destination"));
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.equal(activeCalls.length, readsBeforeSignOut);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("the page-depth safety cap shows a lower bound instead of a complete Active Rides count", async () => {
  const t = await setup();
  const { RideMinePage } = await import("../packages/frontend/src/rides/RideMinePage");
  const original = globalThis.fetch;
  let truncatedFeed = true;
  const activePages: string[] = [];
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.pathname.endsWith("/mine/responses")) return json({ items: [], nextCursor: null });
    if (url.searchParams.get("selection") !== "active")
      return json({
        offers: { items: [], nextCursor: null },
        requests: { items: [], nextCursor: null },
        participations: { items: [], nextCursor: null },
      });
    const page = Number(url.searchParams.get("requestCursor") ?? "0");
    activePages.push(String(page));
    const last = !truncatedFeed && page >= 2;
    return json({
      offers: { items: [], nextCursor: null },
      requests: {
        items: [activeRequest(`request-${page}`, `Destination ${page}`)],
        nextCursor: last ? null : String(page + 1),
      },
      participations: { items: [], nextCursor: null },
    });
  };
  try {
    const capped = t.render(t.wrap(t.React.createElement(RideMinePage)));
    await capped.findByRole("tab", { name: "Active Rides" });
    // Ten pages are read, then the cap stops: the heading says "10+", never a bare "10".
    await t.waitFor(() =>
      assert.equal(capped.container.querySelector(".ride-mine-panel__count")?.textContent, "10+"),
    );
    t.cleanup();

    // A list that really ends inside the cap is a complete, exact count.
    truncatedFeed = false;
    activePages.length = 0;
    const complete = t.render(t.wrap(t.React.createElement(RideMinePage)));
    await complete.findByRole("tab", { name: "Active Rides" });
    await t.waitFor(() =>
      assert.equal(complete.container.querySelector(".ride-mine-panel__count")?.textContent, "3"),
    );
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

const rideBoardItem = {
  id: "request-1",
  destinationLabel: "Sousse",
  pickupAreaLabel: "Ariana",
  desiredDepartureAt: "2099-12-01T10:00:00.000Z",
  passengerCount: 1,
  status: "OPEN",
  expiresAt: "2099-12-02T10:00:00.000Z",
};

async function rideBoardFixture(t: Awaited<ReturnType<typeof setup>>) {
  const { useCommunityNowSources } =
    await import("../packages/frontend/src/discovery/useCommunityNowSources");
  const { RoutedFrontendProvider } = await import("./helpers/routed-frontend.ts");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const transport = { baseUrl: "http://api.test" };
  let snapshot!: ReturnType<typeof useCommunityNowSources>;
  function BoardProbe() {
    snapshot = useCommunityNowSources({ kind: "HOOMA", targetId: "community-1" }, true);
    return null;
  }
  const page = (accountId: string | null) =>
    t.React.createElement(
      RoutedFrontendProvider,
      { transport },
      t.React.createElement(HoomaIdentityScope, { accountId }, t.React.createElement(BoardProbe)),
    );
  return { page, state: () => snapshot };
}

test("a withdrawn Ride leaves the scoped board without fetching private Ride activity", async () => {
  const t = await setup();
  const fixture = await rideBoardFixture(t);
  const original = globalThis.fetch;
  let available = true;
  const privateReads: string[] = [];
  try {
    globalThis.fetch = async (input) => {
      const path = String(input);
      if (path.includes("/rides/mine")) privateReads.push(path);
      return json({
        items: path.includes("/rides/communities/") && available ? [rideBoardItem] : [],
      });
    };
    t.render(fixture.page("account-a"));
    await t.waitFor(() => assert.equal(fixture.state().slides[0]?.card.id, rideBoardItem.id));
    available = false;
    await t.act(async () => {
      await fixture.state().refresh("ride");
    });
    assert.equal(fixture.state().slides.length, 0);
    assert.deepEqual(privateReads, []);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("a board Ride that expires far in the future cannot overflow the expiry timer", async () => {
  const t = await setup();
  const fixture = await rideBoardFixture(t);
  const original = globalThis.fetch;
  const delays: number[] = [];
  const realSetTimeout = globalThis.window.setTimeout.bind(globalThis.window);
  globalThis.window.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) => {
    delays.push(Number(delay ?? 0));
    return realSetTimeout(handler, delay && delay > 2147483647 ? 3_600_000 : delay, ...rest);
  }) as typeof globalThis.window.setTimeout;
  try {
    globalThis.fetch = async (input) =>
      json({ items: String(input).includes("/rides/communities/") ? [rideBoardItem] : [] });
    t.render(fixture.page("account-a"));
    await t.waitFor(() => assert.equal(fixture.state().slides.length, 1));
    assert.ok(delays.length > 0);
    assert.ok(delays.every((delay) => delay <= 2147483647));
  } finally {
    globalThis.window.setTimeout = realSetTimeout as typeof globalThis.window.setTimeout;
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("My Rides history and Community response state never carry over to a different account", async () => {
  const t = await setup();
  const { RideMinePage } = await import("../packages/frontend/src/rides/RideMinePage");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const original = globalThis.fetch;
  let account = "account-a";
  let releaseB: () => void = () => undefined;
  const gateB = new Promise<void>((resolve) => (releaseB = resolve));
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (account === "account-b") await gateB;
    if (url.pathname.endsWith("/mine/responses")) return json({ items: [], nextCursor: null });
    const mine = (label: string) => ({
      offers: { items: [], nextCursor: null },
      requests: {
        items:
          url.searchParams.get("selection") === "active"
            ? []
            : [{ ...activeRequest(`request-${label}`, `Private ${label}`), status: "COMPLETED" }],
        nextCursor: null,
      },
      participations: { items: [], nextCursor: null },
    });
    return json(mine(account === "account-a" ? "A" : "B"));
  };
  // One transport for the whole run: only the identity changes, exactly as in the application.
  const transport = { baseUrl: "http://api.test" };
  const { RoutedFrontendProvider } = await import("./helpers/routed-frontend.ts");
  const page = (accountId: string | null) =>
    t.React.createElement(
      RoutedFrontendProvider,
      { transport },
      t.React.createElement(HoomaIdentityScope, { accountId }, t.React.createElement(RideMinePage)),
    );
  try {
    const view = t.render(page("account-a"));
    t.fireEvent.click(await view.findByRole("tab", { name: /My Requests/ }));
    await view.findByText("Private A");

    // The identity changes while the page is still mounted: account A's history is gone at once,
    // before account B's reads have completed.
    account = "account-b";
    view.rerender(page("account-b"));
    assert.ok(!view.queryByText("Private A"));
    releaseB();
    t.fireEvent.click(await view.findByRole("tab", { name: /My Requests/ }));
    await view.findByText("Private B");
    assert.ok(!view.queryByText("Private A"));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("parallel Ride board reads are deduplicated and old results cannot cross accounts", async () => {
  const t = await setup();
  const fixture = await rideBoardFixture(t);
  const original = globalThis.fetch;
  const held: Array<(items: unknown[]) => void> = [];
  try {
    globalThis.fetch = async (input) => {
      if (!String(input).includes("/rides/communities/")) return json({ items: [] });
      return new Promise<Response>((resolve) => held.push((items) => resolve(json({ items }))));
    };
    const view = t.render(fixture.page("account-a"));
    await t.waitFor(() => assert.equal(held.length, 1));
    await t.act(async () => {
      assert.equal(await fixture.state().refresh("ride"), false);
    });
    assert.equal(held.length, 1);
    view.rerender(fixture.page("account-b"));
    await t.waitFor(() => assert.equal(held.length, 2));
    await t.act(async () => held[0]!([rideBoardItem]));
    assert.equal(fixture.state().slides.length, 0);
    await t.act(async () => held[1]!([]));
    assert.equal(fixture.state().sources.ride.status, "ready");
    assert.equal(fixture.state().slides.length, 0);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("an accept confirmed for a previous identity cannot touch the current account's Active Rides", async () => {
  const t = await setup();
  const { useActiveRides } = await import("../packages/frontend/src/rides/useActiveRides");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const { RoutedFrontendProvider } = await import("./helpers/routed-frontend.ts");
  const original = globalThis.fetch;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.includes("/mine/responses?")) return json({ items: [], nextCursor: null });
    return json({
      offers: { items: [], nextCursor: null },
      requests: { items: [activeRequest("request-b", "Account B Ride")], nextCursor: null },
      participations: { items: [], nextCursor: null },
    });
  };
  let adoptFromAccountA: ((ride: never) => void) | null = null;
  function Probe({ owner }: { owner: string }) {
    const { rides, adopt } = useActiveRides({ poll: false });
    if (owner === "account-a") adoptFromAccountA = adopt as never;
    return t.React.createElement(
      "p",
      { "data-testid": "rides" },
      rides.map((r) => r.destination).join("|"),
    );
  }
  const transport = { baseUrl: "http://api.test" };
  const tree = (accountId: string) =>
    t.React.createElement(
      RoutedFrontendProvider,
      { transport },
      t.React.createElement(
        HoomaIdentityScope,
        { accountId },
        t.React.createElement(Probe, { owner: accountId }),
      ),
    );
  try {
    const view = t.render(tree("account-a"));
    await t.waitFor(() =>
      assert.ok(view.getByTestId("rides").textContent?.includes("Account B Ride")),
    );
    view.rerender(tree("account-b"));
    await t.waitFor(() => assert.equal(view.getByTestId("rides").textContent, "Account B Ride"));
    // The Accept of account A resolves only now.
    t.act(() =>
      adoptFromAccountA!({
        requestId: "request-a",
        role: "PASSENGER",
        destination: "Account A Ride",
        departureAt: at,
        href: "/rides/requests/request-a",
      } as never),
    );
    assert.equal(view.getByTestId("rides").textContent, "Account B Ride");
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("Ride board access denial clears the card and a transient fault preserves the last read", async () => {
  const t = await setup();
  const fixture = await rideBoardFixture(t);
  const original = globalThis.fetch;
  let outcome: "ok" | "revoked" | "signed-out" | "fault" = "ok";
  globalThis.fetch = async (input) => {
    const path = String(input);
    if (!path.includes("/rides/communities/")) return json({ items: [] });
    if (outcome === "revoked")
      return json({ error: { code: "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN" } }, 403);
    if (outcome === "signed-out") return json({ error: { code: "AUTH_REQUIRED" } }, 401);
    if (outcome === "fault") return json({ error: { message: "down" } }, 500);
    return json({ items: [rideBoardItem] });
  };
  try {
    for (const denial of ["revoked", "signed-out"] as const) {
      outcome = "ok";
      t.render(fixture.page("account-a"));
      await t.waitFor(() => assert.equal(fixture.state().slides.length, 1));
      outcome = "fault";
      await t.act(async () => {
        await fixture.state().refresh("ride");
      });
      assert.equal(fixture.state().slides.length, 1);
      assert.equal(fixture.state().sources.ride.stale, true);
      outcome = denial;
      await t.act(async () => {
        await fixture.state().refresh("ride");
      });
      assert.equal(fixture.state().slides.length, 0);
      assert.equal(fixture.state().accessDenied, true);
      t.cleanup();
    }
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});
