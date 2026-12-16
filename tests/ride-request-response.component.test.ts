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
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideRequestResponsePanel, RideMineResponseCard } =
    await import("../packages/frontend/src/rides/RideRequestResponses");
  const wrap = (child: unknown) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      child as never,
    );
  return { React, wrap, RideRequestResponsePanel, RideMineResponseCard, ...testing };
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

test("a driver reconciles a saved response when the create response is lost", async () => {
  const t = await setup();
  let saved = false;
  let posts = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (init?.method === "POST") {
      posts++;
      saved = true;
      throw new TypeError("connection closed after server commit");
    }
    if (url.includes("/responses/me"))
      return json(
        saved
          ? { response: response("OFFERED"), canRespond: false }
          : { response: null, canRespond: true },
      );
    throw new Error(`Unexpected request after lost driver response: ${url}`);
  };
  try {
    const view = t.render(
      withParentRefresh(t, { requestId: "request-1", owner: false, canDecide: false }),
    );
    t.fireEvent.click(await view.findByText("Offer a lift"));
    await view.findByText("Pending");
    assert.equal(view.queryByText("Unable to offer a lift"), null);
    assert.equal(posts, 1);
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

test("the owner reconciles an accepted driver when the acceptance response is lost", async () => {
  const t = await setup();
  let accepted = false;
  let posts = 0;
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (init?.method === "POST") {
      posts++;
      accepted = true;
      throw new TypeError("connection closed after server commit");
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
    assert.equal(view.queryByText("Unable to accept this driver"), null);
    assert.equal(view.queryByText("Accept"), null);
    assert.equal(posts, 1);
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
      t.React.createElement(t.RideMineResponseCard, {
        response: {
          ...response("ACCEPTED"),
          request: request("MATCHED", at),
          detailHref: "/rides/requests/request-1",
        } as never,
        now,
      }),
    );
    assert.ok(selected.getByText(/Accepted · Request matched/));
    assert.equal(
      selected.container.querySelector("a")?.getAttribute("href"),
      "/rides/requests/request-1",
    );
    t.cleanup();
    // Once the Request has actually expired, history stays visible without a link.
    const expired = t.render(
      t.React.createElement(t.RideMineResponseCard, {
        response: {
          ...response("ACCEPTED"),
          request: request("EXPIRED", at),
          detailHref: null,
        } as never,
        now,
      }),
    );
    assert.ok(expired.getByText(/Accepted · Request expired/));
    assert.equal(expired.container.querySelector("a"), null);
    t.cleanup();
    const open = t.render(
      t.React.createElement(t.RideMineResponseCard, {
        response: {
          ...response("OFFERED"),
          request: request("OPEN", "2026-12-03T00:00:00.000Z"),
          detailHref: "/rides/requests/request-1",
        } as never,
        now,
      }),
    );
    assert.ok(open.getByText(/Pending · Request open/));
    assert.equal(
      open.container.querySelector("a")?.getAttribute("href"),
      "/rides/requests/request-1",
    );
    t.cleanup();

    // Community history opens only through the server-decided Community context.
    const community = t.render(
      t.React.createElement(t.RideMineResponseCard, {
        response: {
          ...response("OFFERED"),
          request: request("OPEN", "2026-12-03T00:00:00.000Z"),
          detailHref: "/rides/requests/request-1?community=community-1",
        } as never,
        now,
      }),
    );
    assert.equal(
      community.container.querySelector("a")?.getAttribute("href"),
      "/rides/requests/request-1?community=community-1",
    );
    t.cleanup();

    // No authorized context: the saved response stays visible without a broken link.
    const noContext = t.render(
      t.React.createElement(t.RideMineResponseCard, {
        response: {
          ...response("OFFERED"),
          request: request("OPEN", "2026-12-03T00:00:00.000Z"),
          detailHref: null,
        } as never,
        now,
      }),
    );
    assert.ok(noContext.getByText(/Pending · Request open/));
    assert.equal(noContext.container.querySelector("a"), null);
    t.cleanup();

    // The saved direction comes from stored enums, and a pending response on a closed Request says so.
    const closed = t.render(
      t.React.createElement(t.RideMineResponseCard, {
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
    );
    assert.ok(closed.getByText("Match Day · Ride to the game"));
    assert.ok(closed.getByText(/No decision · Request cancelled/));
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

/** Opens the Community HOOMA NOW card for one Request with the given Request-owned reads. */
async function openCommunityCard(
  interaction: Record<string, unknown> | { status: number },
  item = communityItem(),
  ownerResponses = false,
) {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  const calls: string[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url.replace("http://api.test/api/v1", "")}`);
    if (url.includes("/whistles/contexts/RIDE/"))
      return json({ items: [], remainingToday: 5, resetsAt: at, nextCursor: null });
    if (url.includes("/interaction"))
      return "status" in interaction
        ? json(
            { error: { code: "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN", message: "No" } },
            interaction.status,
          )
        : json(interaction);
    if (init?.method === "POST") return json(response("OFFERED"), 201);
    if (url.endsWith("/responses/me")) return json({ response: null, canRespond: true });
    if (url.includes("/responses"))
      return json({
        items: ownerResponses
          ? [
              {
                ...response("OFFERED"),
                driver: { displayName: "Sami", username: "sami", photoUrl: null },
              },
            ]
          : [],
        nextCursor: null,
      });
    return json({ items: [item], nextCursor: null });
  };
  const view = t.render(
    t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
  );
  t.fireEvent.click(await view.findByText("View ride request"));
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

const requester = { displayName: "Maya", username: "maya", photoUrl: null };

test("an eligible Community member offers a lift from the shared Request and sees no internal ID or repeated facts", async () => {
  const card = await openCommunityCard({
    requestId: "request-1",
    requester,
    canWhistle: true,
    isRequester: false,
  });
  try {
    card.t.fireEvent.click(await card.view.findByText("Offer a lift"));
    await card.view.findByText("Open Ride request details");
    assert.ok(card.calls.includes("POST /rides/requests/request-1/responses"));
    assert.equal(card.view.queryByText(/Request ID/), null);
    assert.equal(card.view.queryByText("Hi"), null);
    assert.equal(card.view.getAllByText("Note: Hi").length, 1);
    assert.equal(card.view.queryByText(/Depart:/), null);
    // Community membership never reads the owner or pickup endpoints.
    assert.equal(
      card.calls.some((call) => /\/manage|meeting-point/.test(call)),
      false,
    );
  } finally {
    card.done();
  }
});

test("the Request owner manages driver responses from the shared Request through the owner endpoint only", async () => {
  const card = await openCommunityCard(
    { requestId: "request-1", requester, canWhistle: false, isRequester: true },
    communityItem(),
    true,
  );
  try {
    await card.view.findByText("Sami (@sami)");
    assert.ok(card.view.getByText("Manage this Ride request"));
    assert.ok(
      card.calls.some((call) => call.startsWith("GET /rides/requests/request-1/responses?")),
    );
    assert.equal(card.calls.includes("GET /rides/requests/request-1/responses/me"), false);
    assert.equal(card.view.queryByText("Offer a lift"), null);
  } finally {
    card.done();
  }
});

test("an ordinary Request and an unauthorized viewer load no driver-response reads", async () => {
  const ordinary = await openCommunityCard(
    { requestId: "request-1", requester, canWhistle: true, isRequester: false },
    communityItem({ endpointPolicy: null, matchDayLeg: null }),
  );
  try {
    await ordinary.view.findByText("REQUESTED BY");
    assert.equal(
      ordinary.calls.some((call) => /\/requests\/[^/?]+\/responses/.test(call)),
      false,
    );
  } finally {
    ordinary.done();
  }
  const denied = await openCommunityCard({ status: 403 });
  try {
    await denied.view.findByRole("alert").catch(() => undefined);
    assert.equal(denied.view.queryByText("Offer a lift"), null);
    assert.equal(
      denied.calls.some((call) => /\/requests\/[^/?]+\/responses/.test(call)),
      false,
    );
  } finally {
    denied.done();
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

test("HOOMA NOW shows a compact Your Ride row only for the viewer's own live accepted Rides", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  const original = globalThis.fetch;
  const calls: string[] = [];
  try {
    globalThis.fetch = activeRideTransport({ passenger: true, driver: true }, calls);
    const view = t.render(
      t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
    );
    await view.findByText("Tunis Airport");
    await view.findByText("Stade Olympique");
    const links = view
      .getAllByText("Open Ride")
      .map((link) => link.closest("a")?.getAttribute("href"));
    assert.deepEqual(links.sort(), [
      "/rides/requests/request-driver",
      "/rides/requests/request-own",
    ]);
    assert.ok(view.getByText(/YOUR RIDE · PASSENGER/));
    assert.ok(view.getByText(/YOUR RIDE · DRIVER/));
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
    globalThis.fetch = activeRideTransport({ passenger: false, driver: false }, []);
    const unrelated = t.render(
      t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
    );
    await unrelated.findByText(/No live Ride requests in HOOMA NOW/);
    assert.equal(unrelated.queryByText("Open Ride"), null);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("My Rides shows each active Ride once above the category tabs and keeps every history record", async () => {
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
    await view.findByText("Active Rides");
    const tabs = view.getAllByRole("tab").map((tab) => tab.textContent);
    assert.deepEqual(tabs, ["My Offers0", "My Requests1+", "My Driver Responses0", "My Trips0"]);
    // Active Rides sit above the category line, once each, with the owner's lifecycle controls.
    const active = view.container.querySelector(".ride-active-list");
    const tablist = view.getByRole("tablist");
    assert.ok(active && active.compareDocumentPosition(tablist) & 4);
    assert.equal(view.getAllByText("Open Ride").length, 2);
    assert.ok(view.getByText("Cancel request"));
    assert.ok(view.getByText("Mark fulfilled"));

    // Selecting a category shows only its records; the live Ride is not repeated, history is kept.
    t.fireEvent.click(view.getByRole("tab", { name: /My Requests/ }));
    await view.findByText("Carthage");
    assert.equal(view.getAllByText("Tunis Airport").length, 1);
    assert.equal(view.queryByText("No Ride offers yet."), null);
    t.fireEvent.click(view.getByRole("tab", { name: /My Trips/ }));
    await view.findByText("No passenger trips yet.");
    assert.equal(view.queryByText("Carthage"), null);
    assert.equal(view.getAllByText("Tunis Airport").length, 1);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("Active Rides load every page and clear when authorization is lost", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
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
    const view = t.render(
      t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
    );
    await view.findByText("First");
    await view.findByText("Second");
    denied = true;
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
    await t.waitFor(() => assert.equal(view.queryByText("Open Ride"), null));
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("accepting a driver never leaves the owner without Open Ride, whichever read finishes", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  const original = globalThis.fetch;
  let accepted = false;
  let activeReadFails = false;
  let feedReads = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.includes("/whistles/contexts/"))
      return json({ items: [], remainingToday: 5, resetsAt: at, nextCursor: null });
    if (url.includes("/interaction"))
      return json({ requestId: "request-1", requester, canWhistle: false, isRequester: true });
    if (init?.method === "POST") {
      accepted = true;
      return json(response("ACCEPTED"));
    }
    if (url.includes("selection=active")) {
      if (activeReadFails && accepted) return json({ error: { message: "down" } }, 500);
      if (url.includes("/mine/responses?")) return json({ items: [], nextCursor: null });
      return json({
        offers: { items: [], nextCursor: null },
        requests: {
          items: accepted ? [activeRequest("request-1", "Sousse")] : [],
          nextCursor: null,
        },
        participations: { items: [], nextCursor: null },
      });
    }
    if (url.includes("/rides/communities/")) {
      feedReads++;
      return json({ items: accepted ? [] : [communityItem()], nextCursor: null });
    }
    return json({
      items: [
        {
          ...response(accepted ? "ACCEPTED" : "OFFERED"),
          driver: { displayName: "Sami", username: "sami", photoUrl: null },
        },
      ],
      nextCursor: null,
    });
  };
  try {
    for (const failActiveRead of [false, true]) {
      accepted = false;
      activeReadFails = failActiveRead;
      feedReads = 0;
      const view = t.render(
        t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
      );
      t.fireEvent.click(await view.findByText("View ride request"));
      t.fireEvent.click(await view.findByText("Accept"));
      // Whether or not the private list could be read, the member keeps one Open Ride entry (adopted
      // from the accept) and the public card leaves with the feed.
      const row = await view.findByText("YOUR RIDE · PASSENGER");
      assert.ok(row);
      await t.waitFor(() => assert.ok(!view.queryByText("View ride request")));
      assert.equal(view.getAllByText("Open Ride").length, 1);
      t.cleanup();
    }
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("an accepted Ride stays reachable from the member's own entry while public polling runs independently", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  Object.defineProperty(globalThis.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const original = globalThis.fetch;
  let accepted = false;
  let activeReadable = false;
  let releaseActive: () => void = () => undefined;
  const activeGate = new Promise<void>((resolve) => (releaseActive = resolve));
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.includes("/whistles/contexts/"))
      return json({ items: [], remainingToday: 5, resetsAt: at, nextCursor: null });
    if (url.includes("/interaction"))
      return json({ requestId: "request-1", requester, canWhistle: false, isRequester: true });
    if (init?.method === "POST") {
      accepted = true;
      return json(response("ACCEPTED"));
    }
    if (url.includes("selection=active")) {
      if (accepted) await activeGate;
      if (url.includes("/mine/responses?")) return json({ items: [], nextCursor: null });
      return json({
        offers: { items: [], nextCursor: null },
        requests: {
          items: accepted && activeReadable ? [activeRequest("request-1", "Sousse")] : [],
          nextCursor: null,
        },
        participations: { items: [], nextCursor: null },
      });
    }
    if (url.includes("/rides/communities/"))
      return json({ items: accepted ? [] : [communityItem()], nextCursor: null });
    return json({
      items: [
        {
          ...response(accepted ? "ACCEPTED" : "OFFERED"),
          driver: { displayName: "Sami", username: "sami", photoUrl: null },
        },
      ],
      nextCursor: null,
    });
  };
  try {
    const view = t.render(
      t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
    );
    t.fireEvent.click(await view.findByText("View ride request"));
    t.fireEvent.click(await view.findByText("Accept"));
    await t.waitFor(() => assert.equal(accepted, true));
    // The member returns to the tab: the poll's feed read no longer lists the Request, but the
    // authorized Ride entry is not readable yet, so the accepted card (and its Open Ride) must stay.
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
    // The feed is authoritative: the public card leaves with the server's feed. The member's own
    // entry is already there (adopted from the accept) although the private read is still in flight.
    await view.findByText("YOUR RIDE · PASSENGER");
    await t.waitFor(() => assert.ok(!view.queryByText("Hide details")));
    assert.equal(view.getAllByText("Open Ride").length, 1);
    // The authoritative read then confirms it: still exactly one entry.
    activeReadable = true;
    releaseActive();
    await t.waitFor(() => assert.equal(view.getAllByText("YOUR RIDE · PASSENGER").length, 1));
    assert.equal(view.getAllByText("Open Ride").length, 1);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("a changed or signed-out account never sees the previous account's Active Rides", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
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
        t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" }),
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
    await capped.findByText("Active Rides");
    // Ten pages are read, then the cap stops: the heading says "10+", never a bare "10".
    await t.waitFor(() =>
      assert.equal(
        capped.container.querySelector(".ride-active-heading .ride-count-badge")?.textContent,
        "10+",
      ),
    );
    t.cleanup();

    // A list that really ends inside the cap is a complete, exact count.
    truncatedFeed = false;
    activePages.length = 0;
    const complete = t.render(t.wrap(t.React.createElement(RideMinePage)));
    await complete.findByText("Active Rides");
    await t.waitFor(() =>
      assert.equal(
        complete.container.querySelector(".ride-active-heading .ride-count-badge")?.textContent,
        "3",
      ),
    );
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("the public feed stays authoritative: a Request that left it is never kept because a private read failed", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  Object.defineProperty(globalThis.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const original = globalThis.fetch;
  let feedHasRequest = true;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    // Every private Ride read fails.
    if (url.includes("selection=active")) return json({ error: { message: "down" } }, 500);
    if (url.includes("/rides/communities/"))
      return json({ items: feedHasRequest ? [communityItem()] : [], nextCursor: null });
    throw new Error(`Unexpected ${url}`);
  };
  try {
    const view = t.render(
      t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
    );
    await view.findByText("View ride request");
    // The Request is cancelled, expires, is withdrawn or the member loses access to the Community:
    // the server stops listing it. The failing private read must not keep the advertisement alive.
    feedHasRequest = false;
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
    await t.waitFor(() => assert.ok(!view.queryByText("View ride request")));
    await view.findByText(/No live Ride requests in HOOMA NOW/);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("a Request that expires far in the future never arms an out-of-range timer that spins the feed", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  const original = globalThis.fetch;
  const delays: number[] = [];
  const realSetTimeout = globalThis.window.setTimeout.bind(globalThis.window);
  globalThis.window.setTimeout = ((handler: TimerHandler, delay?: number, ...rest: unknown[]) => {
    delays.push(Number(delay ?? 0));
    // A browser clamps a delay above 2^31-1 ms to 1 ms; never run such a timer here.
    return realSetTimeout(handler, delay && delay > 2147483647 ? 3_600_000 : delay, ...rest);
  }) as typeof globalThis.window.setTimeout;
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.includes("selection=active")) return json({ error: { message: "down" } }, 500);
    if (url.includes("/rides/communities/"))
      return json({ items: [communityItem()], nextCursor: null });
    throw new Error(`Unexpected ${url}`);
  };
  try {
    const view = t.render(
      t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
    );
    await view.findByText("View ride request");
    assert.ok(delays.length > 0);
    assert.ok(
      delays.every((delay) => delay <= 2147483647),
      `timer delays must stay within the 32-bit limit: ${delays.filter((d) => d > 2147483647)}`,
    );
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
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const page = (accountId: string | null) =>
    t.React.createElement(
      HoomaFrontendProvider,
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

test("an older public feed read can never overwrite a newer one or another account's view", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  Object.defineProperty(globalThis.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const original = globalThis.fetch;
  const feedReads: Array<(items: unknown[]) => void> = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.includes("selection=active")) return json({ items: [], nextCursor: null });
    if (url.includes("/rides/communities/"))
      return new Promise<Response>((resolve) =>
        feedReads.push((items) => resolve(json({ items, nextCursor: null }))),
      );
    throw new Error(`Unexpected ${url}`);
  };
  const transport = { baseUrl: "http://api.test" };
  const section = (accountId: string | null) =>
    t.React.createElement(
      HoomaFrontendProvider,
      { transport },
      t.React.createElement(
        HoomaIdentityScope,
        { accountId },
        t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" }),
      ),
    );
  try {
    const view = t.render(section("account-a"));
    await t.waitFor(() => assert.equal(feedReads.length, 1));
    await t.act(async () => feedReads[0]!([communityItem()]));
    await view.findByText("View ride request");

    // An older read (started first) resolves AFTER a newer one: the newer answer must stand.
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
    await t.waitFor(() => assert.equal(feedReads.length, 3));
    await t.act(async () => feedReads[2]!([]));
    await t.waitFor(() => assert.ok(!view.queryByText("View ride request")));
    await t.act(async () => feedReads[1]!([communityItem()]));
    assert.ok(!view.queryByText("View ride request"));

    // A read begun for account A resolves after the identity changed: it must not appear for B.
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
    await t.waitFor(() => assert.equal(feedReads.length, 4));
    view.rerender(section("account-b"));
    await t.waitFor(() => assert.equal(feedReads.length, 5));
    await t.act(async () => feedReads[3]!([communityItem()]));
    assert.ok(!view.queryByText("View ride request"));
    await t.act(async () => feedReads[4]!([]));
    await view.findByText(/No live Ride requests in HOOMA NOW/);
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});

test("an accept confirmed for a previous identity cannot touch the current account's Active Rides", async () => {
  const t = await setup();
  const { useActiveRides } = await import("../packages/frontend/src/rides/useActiveRides");
  const { HoomaIdentityScope } = await import("../packages/frontend/src/identity-scope");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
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
      HoomaFrontendProvider,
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

test("an explicit access denial clears the Community feed at once, while a transient fault keeps it", async () => {
  const t = await setup();
  const { CommunityHoomaNowSection } =
    await import("../packages/frontend/src/discovery/HoomaNowSection");
  Object.defineProperty(globalThis.document, "visibilityState", {
    value: "visible",
    configurable: true,
  });
  const original = globalThis.fetch;
  type Outcome = "ok" | "revoked" | "signed-out" | "fault";
  let outcome: Outcome = "ok";
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.includes("/banners/")) return json({ error: { message: "off" } }, 404);
    if (url.includes("selection=active")) return json({ items: [], nextCursor: null });
    if (url.includes("/rides/communities/")) {
      if (outcome === "revoked")
        return json(
          { error: { code: "RIDE_REQUEST_COMMUNITY_FEED_FORBIDDEN", message: "no" } },
          403,
        );
      if (outcome === "signed-out")
        return json({ error: { code: "AUTH_REQUIRED", message: "sign in" } }, 401);
      if (outcome === "fault") return json({ error: { message: "down" } }, 500);
      return json({ items: [communityItem()], nextCursor: null });
    }
    throw new Error(`Unexpected ${url}`);
  };
  const poll = () =>
    t.act(() => {
      globalThis.document.dispatchEvent(new globalThis.Event("visibilitychange"));
    });
  try {
    for (const denial of ["revoked", "signed-out"] as const) {
      outcome = "ok";
      const view = t.render(
        t.wrap(t.React.createElement(CommunityHoomaNowSection, { communityId: "community-1" })),
      );
      await view.findByText("View ride request");
      // A transient fault keeps the last known feed (and says the refresh paused)...
      outcome = "fault";
      poll();
      await view.findByText(/Live refresh paused/);
      assert.ok(view.queryByText("View ride request"));
      // ...but an explicit denial leaves no restricted advertisement on screen.
      outcome = denial;
      poll();
      await t.waitFor(() => assert.ok(!view.queryByText("View ride request")));
      t.cleanup();
    }
  } finally {
    t.cleanup();
    globalThis.fetch = original;
  }
});
