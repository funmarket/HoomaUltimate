import assert from "node:assert/strict";
import test from "node:test";

/**
 * Behavioural coverage for the Ride request journey: Pick Me Up's freshly acquired current location,
 * Watch and published Event references, Match Day context and editing a stored Match Day leg. The
 * real page renders in jsdom against a stubbed HTTP transport and device geolocation, so each
 * assertion reads the request body the page would send. Testing Library is loaded only after the
 * jsdom globals exist, as elsewhere in this directory.
 */

import { registerHooks } from "node:module";
import type * as RtlTypes from "@testing-library/react";

type Rtl = typeof RtlTypes;
type RecordedCall = {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown> | null;
};
type Fix = { readonly latitude: number; readonly longitude: number; readonly accuracy: number };
/** A fixed geolocation outcome, or "manual": callbacks are held and resolved by the test in any order. */
type Geolocation = { readonly fix: Fix } | { readonly errorCode: number } | "manual";
type PendingAcquisition = {
  readonly success: (position: { coords: Fix; timestamp: number }) => void;
  readonly failure: (error: { code: number; message: string }) => void;
  readonly options: PositionOptions;
};
type View = ReturnType<Rtl["render"]> & {
  readonly geolocationCalls: PositionOptions[];
  readonly geoPending: PendingAcquisition[];
  readonly changePermission: (state: PermissionState) => void;
};

let rtl: Rtl;

// The real map picker mounts under jsdom only with a MapLibre stand-in; WebGL is unavailable here.
class MapFake {
  handlers: Record<string, unknown> = {};
  center = { lng: 0, lat: 0 };
  keyboard = { disableRotation() {} };
  touchZoomRotate = { disableRotation() {} };
  constructor(options: { center?: [number, number] } = {}) {
    this.center = { lng: options.center?.[0] ?? 0, lat: options.center?.[1] ?? 0 };
  }
  addControl() {}
  on(event: string, callback: unknown) {
    this.handlers[event] = callback;
  }
  getCenter() {
    return this.center;
  }
  flyTo() {}
  remove() {}
}
class MarkerFake {
  setLngLat() {
    return this;
  }
  addTo() {
    return this;
  }
  on() {}
}
(globalThis as Record<string, unknown>).__requestMapHarness = { Map: MapFake, Marker: MarkerFake };
registerHooks({
  resolve(specifier, context, next) {
    if (specifier === "maplibre-gl") {
      const source =
        "export const Map=globalThis.__requestMapHarness.Map, Marker=globalThis.__requestMapHarness.Marker; export class NavigationControl{}; export function setWorkerUrl(){}";
      return { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true };
    }
    if (specifier.includes("?worker&url"))
      return { url: "data:text/javascript,export default '/worker.js'", shortCircuit: true };
    if (specifier.endsWith(".css"))
      return { url: "data:text/javascript,export default {}", shortCircuit: true };
    return next(specifier, context);
  },
});

const now = "2030-06-12T12:00:00.000Z";
const future = "2030-06-13T12:00:00.000Z";
const firstFix: Fix = { latitude: 36.8, longitude: 10.18, accuracy: 12 };
const secondFix: Fix = { latitude: 36.9, longitude: 10.3, accuracy: 9 };

const pitchPlace = {
  id: "pitch-1",
  name: "North Pitch",
  city: "Tunis",
  houma: "Menzah",
  address: "1 Road",
  imageUrl: null,
  latitude: 36.84,
  longitude: 10.2,
  status: "APPROVED",
};

const approvedPlace = {
  id: "place-1",
  name: "Cafe Thirteen",
  city: "Tunis",
  houma: "Bardo",
  address: "13 Road",
  imageUrl: null,
  images: [],
  latitude: 36.81,
  longitude: 10.13,
  status: "APPROVED",
};

const watchEvent = {
  id: "event-watch-1",
  title: "Derby Night",
  startsAt: now,
  status: "PUBLISHED",
  type: "WATCH",
  place: pitchPlace,
  venueName: "North Pitch",
  address: "1 Road",
};

function ownerRequest(overrides: Record<string, unknown> = {}) {
  return {
    id: "req-1",
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Stade Olympique" },
    customDestinationLocation: null,
    pickupAreaLabel: "Menzah",
    pickupLocation: null,
    pickupPlaceId: null,
    pickupEventId: null,
    matchDayLeg: null,
    desiredDepartureAt: future,
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: future,
    createdAt: now,
    updatedAt: now,
    requesterUserId: "me",
    audience: { scope: "GLOBAL" },
    ...overrides,
  };
}

/** The signed-in response the page reads for its HOOMA memberships; a non-200 status is a lookup failure. */
type SessionStub = { readonly status: number; readonly body: unknown };

/** Stubs the HTTP surface the request page reads and records every write it makes. */
function transportRoutes(
  calls: RecordedCall[],
  manage: unknown,
  patchError: { status: number; code: string; message: string } | null = null,
  searchResults: readonly unknown[] = [],
  session: SessionStub = { status: 200, body: null },
) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    if (method !== "GET") calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith("/api/public/v1/auth/session"))
      return session.status === 200
        ? Response.json(session.body)
        : Response.json({ code: "INTERNAL", message: "lookup failed" }, { status: session.status });
    if (url.pathname.endsWith("/api/public/v1/rides/requests"))
      return Response.json({ items: [], nextCursor: null });
    if (url.pathname.endsWith("/manage")) return Response.json(manage);
    if (url.pathname.endsWith("/rides/locations/search")) return Response.json(searchResults);
    if (url.pathname.endsWith("/api/public/v1/places")) return Response.json([approvedPlace]);
    if (url.pathname.endsWith("/api/public/v1/pitch"))
      return Response.json([{ place: { ...pitchPlace, images: [] } }]);
    if (url.searchParams.get("type") === "WATCH")
      return Response.json({ items: [watchEvent], nextCursor: null });
    if (url.pathname.includes("/play/open-matches"))
      return Response.json({ items: [], nextCursor: null });
    if (method === "POST" && url.pathname.endsWith("/api/v1/rides/requests"))
      return Response.json(ownerRequest({ id: "req-new" }));
    if (method === "PATCH" && url.pathname.includes("/api/v1/rides/requests/")) {
      if (patchError)
        return Response.json(
          { error: { code: patchError.code, message: patchError.message } },
          { status: patchError.status },
        );
      return Response.json(ownerRequest());
    }
    return Response.json({ code: "NOT_FOUND", message: "not stubbed" }, { status: 404 });
  };
}

/**
 * Renders RideRequestCreatePage in jsdom with a stubbed transport and device geolocation, runs the
 * assertions, then restores every global it replaced.
 */
async function withRequestPage(
  options: {
    readonly search: string;
    readonly requestId?: string;
    readonly manage?: unknown;
    readonly geolocation?: Geolocation;
    readonly patchError?: { status: number; code: string; message: string };
    readonly searchResults?: readonly unknown[];
    readonly session?: SessionStub;
  },
  run: (view: View, calls: RecordedCall[]) => Promise<void>,
) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: `http://localhost/rides/request${options.search}`,
  });
  const domGlobals = ["window", "document", "HTMLElement", "Element", "Node", "Event", "FormData"];
  const keys = [...domGlobals, "navigator", "fetch", "React"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  for (const key of domGlobals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const calls: RecordedCall[] = [];
  const geolocationCalls: PositionOptions[] = [];
  const geoPending: PendingAcquisition[] = [];
  const outcome = options.geolocation;
  let permission: PermissionState = "granted";
  const permissionStatus = new dom.window.EventTarget();
  Object.defineProperty(permissionStatus, "state", { get: () => permission });
  const changePermission = (state: PermissionState) => {
    permission = state;
    permissionStatus.dispatchEvent(new dom.window.Event("change"));
  };
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: {
      userAgent: "ride-journey-test",
      permissions: { query: async () => permissionStatus },
      geolocation: {
        getCurrentPosition(
          success: (position: { coords: Fix; timestamp: number }) => void,
          failure: (error: { code: number; message: string }) => void,
          positionOptions: PositionOptions,
        ) {
          geolocationCalls.push(positionOptions);
          if (outcome === "manual") geoPending.push({ success, failure, options: positionOptions });
          else if (outcome && "fix" in outcome)
            success({ coords: { ...outcome.fix }, timestamp: Date.now() });
          else if (outcome) failure({ code: outcome.errorCode, message: "" });
        },
      },
    },
  });
  globalThis.fetch = transportRoutes(
    calls,
    options.manage ?? null,
    options.patchError ?? null,
    options.searchResults ?? [],
    options.session,
  ) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    rtl = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { RideRequestCreatePage } =
      await import("../packages/frontend/src/rides/RideRequestCreatePage.tsx");
    const rendered = rtl.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          RideRequestCreatePage,
          options.requestId ? { requestId: options.requestId } : {},
        ),
      ),
    );
    try {
      await run(Object.assign(rendered, { geolocationCalls, geoPending, changePermission }), calls);
    } finally {
      rtl.cleanup();
    }
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else delete (globalThis as unknown as Record<string, unknown>)[key];
    }
  }
}

function clickButton(view: View, name: string) {
  rtl.fireEvent.click(view.getByRole("button", { name }));
}

function submitForm(view: View) {
  rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
}

async function fillDestination(view: View) {
  const input = (await view.findByLabelText(
    /Address or approved place|Where are you going\?/,
  )) as HTMLInputElement;
  rtl.fireEvent.change(input, { target: { value: "Stade Olympique" } });
}

/** Resolves one held acquisition, so the test controls the order in which device callbacks arrive. */
function resolveFix(view: View, index: number, fix: Fix, timestamp = Date.now()) {
  const pending = view.geoPending[index];
  assert.ok(pending, `acquisition ${index} should be pending`);
  rtl.act(() => pending.success({ coords: fix, timestamp }));
}

function failFix(view: View, index: number, code: number) {
  const pending = view.geoPending[index];
  assert.ok(pending, `acquisition ${index} should be pending`);
  rtl.act(() => pending.failure({ code, message: "" }));
}

async function waitForRequest(calls: RecordedCall[]) {
  await rtl.waitFor(() => {
    if (calls.length === 0) throw new Error("no request was sent");
  });
}

/** Submits and asserts that no request was sent, so the page's own guard is what stopped it. */
function submitBlocked(view: View, calls: RecordedCall[]) {
  submitForm(view);
  assert.equal(calls.length, 0, "no request may be sent while the pickup is unconfirmed");
}

async function confirmCurrentLocation(view: View) {
  // The fix arrives from a device callback, so the confirm control must render before it is clicked.
  await view.findByRole("button", { name: "Confirm this pickup point" });
  clickButton(view, "Confirm this pickup point");
  await view.findByText(/Pickup point confirmed from your current location/);
}

test("Pick Me Up offers only the current device location: no area, map, search or other pickup choice", async () => {
  await withRequestPage({ search: "?context=GENERAL&shortcut=pick-me-up" }, async (view) => {
    await view.findByRole("button", { name: "Use my current location" });
    assert.equal(view.queryByLabelText("Pickup area"), null);
    assert.equal(view.queryByRole("button", { name: /Choose private pickup point/ }), null);
    assert.equal(view.queryByRole("button", { name: "Stadium" }), null);
    assert.equal(view.queryByRole("button", { name: "HOOMA Pitches" }), null);
  });
});

test("ordinary GENERAL requests keep the area and private point mechanics and no current-location control", async () => {
  await withRequestPage({ search: "?context=GENERAL" }, async (view) => {
    await view.findByLabelText("Pickup area");
    assert.ok(view.getByRole("button", { name: /Choose private pickup point/ }));
    assert.equal(view.queryByRole("button", { name: "Use my current location" }), null);
  });
});

test("a Pick Me Up request cannot be submitted before a current location is acquired and confirmed", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: { fix: firstFix } },
    async (view, calls) => {
      await fillDestination(view);
      submitBlocked(view, calls);
      await view.findByText(/Confirm your current location/);
    },
  );
});

test("first acquisition and confirmation submits the correct point and nothing else", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: { fix: firstFix } },
    async (view, calls) => {
      clickButton(view, "Use my current location");
      await view.findByRole("button", { name: "Confirm this pickup point" });
      assert.equal(
        view.geolocationCalls[0]?.maximumAge,
        0,
        "a fresh fix is requested, not a cached one",
      );
      assert.equal(view.geolocationCalls[0]?.enableHighAccuracy, true);
      await fillDestination(view);
      await confirmCurrentLocation(view);
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.pickupLocation, {
        label: "Current location",
        latitude: firstFix.latitude,
        longitude: firstFix.longitude,
      });
      assert.equal(calls[0]?.body?.pickupPlaceId, undefined);
      assert.equal(calls[0]?.body?.endpointPolicy, "CURRENT_LOCATION_PICKUP");
    },
  );
});

test("a second acquisition immediately invalidates the first confirmed point", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: "manual" },
    async (view, calls) => {
      await fillDestination(view);
      clickButton(view, "Use my current location");
      resolveFix(view, 0, firstFix);
      await confirmCurrentLocation(view);

      clickButton(view, "Use my current location again");
      // The first point is gone the moment acquisition restarts, before the new fix arrives.
      assert.equal(view.queryByText(/Pickup point confirmed from your current location/), null);
      submitBlocked(view, calls);
    },
  );
});

test("a newly acquired point replaces the previous one only after it is confirmed", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: "manual" },
    async (view, calls) => {
      await fillDestination(view);
      clickButton(view, "Use my current location");
      resolveFix(view, 0, firstFix);
      await confirmCurrentLocation(view);

      clickButton(view, "Use my current location again");
      resolveFix(view, 1, secondFix);
      await view.findByRole("button", { name: "Confirm this pickup point" });
      submitBlocked(view, calls);

      await confirmCurrentLocation(view);
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.pickupLocation, {
        label: "Current location",
        latitude: secondFix.latitude,
        longitude: secondFix.longitude,
      });
    },
  );
});

test("denied permission after a successful acquisition never submits the old coordinates", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: "manual" },
    async (view, calls) => {
      await fillDestination(view);
      clickButton(view, "Use my current location");
      resolveFix(view, 0, firstFix);
      await confirmCurrentLocation(view);

      clickButton(view, "Use my current location again");
      failFix(view, 1, 1);
      assert.match((await view.findByRole("alert")).textContent ?? "", /permission was denied/);
      submitBlocked(view, calls);
    },
  );
});

test("a timeout or unavailable position after a successful acquisition leaves the pickup empty", async () => {
  for (const code of [3, 2]) {
    await withRequestPage(
      { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: "manual" },
      async (view, calls) => {
        await fillDestination(view);
        clickButton(view, "Use my current location");
        resolveFix(view, 0, firstFix);
        await confirmCurrentLocation(view);

        clickButton(view, "Use my current location again");
        failFix(view, 1, code);
        await view.findByRole("alert");
        submitBlocked(view, calls);
      },
    );
  }
});

test("a late callback from a superseded acquisition cannot overwrite the newer position", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: "manual" },
    async (view, calls) => {
      await fillDestination(view);
      clickButton(view, "Use my current location");
      clickButton(view, "Use my current location");
      // The newer acquisition answers first; the superseded one answers late with a different point.
      resolveFix(view, 1, secondFix);
      await view.findByRole("button", { name: "Confirm this pickup point" });
      resolveFix(view, 0, firstFix);

      await confirmCurrentLocation(view);
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.pickupLocation, {
        label: "Current location",
        latitude: secondFix.latitude,
        longitude: secondFix.longitude,
      });
    },
  );
});

test("a late failure from a superseded acquisition cannot clear a newer candidate", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: "manual" },
    async (view) => {
      clickButton(view, "Use my current location");
      clickButton(view, "Use my current location");
      resolveFix(view, 1, secondFix);
      await view.findByRole("button", { name: "Confirm this pickup point" });
      failFix(view, 0, 1);
      assert.equal(view.queryByRole("alert"), null, "the superseded denial is ignored");
      assert.ok(view.getByRole("button", { name: "Confirm this pickup point" }));
    },
  );
});

test("Pick Me Up reports a timeout and an unavailable position as separate messages", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: { errorCode: 3 } },
    async (view) => {
      clickButton(view, "Use my current location");
      assert.match((await view.findByRole("alert")).textContent ?? "", /took too long/);
    },
  );
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: { errorCode: 2 } },
    async (view) => {
      clickButton(view, "Use my current location");
      assert.match((await view.findByRole("alert")).textContent ?? "", /is unavailable/);
    },
  );
});

test("a Watch football event pickup is offered for Off The Game and sent as an Event reference", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view, calls) => {
    clickButton(view, "Off The Game");
    clickButton(view, "Watch football event");
    const eventSelect = (await view.findByLabelText("Watch football event")) as HTMLSelectElement;
    await view.findByRole("option", { name: /Derby Night/ });
    rtl.fireEvent.change(eventSelect, { target: { value: watchEvent.id } });
    assert.equal(
      view.queryByLabelText("Select football pitch"),
      null,
      "the pitch selector is replaced",
    );

    await fillDestination(view);
    submitForm(view);
    await waitForRequest(calls);
    assert.deepEqual(calls[0]?.body?.pickupLocation, { type: "EVENT", eventId: watchEvent.id });
    assert.equal(calls[0]?.body?.matchDayLeg, "OFF_GAME");
  });
});

test("a Match Day request keeps MATCHDAY context with no context selector", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view, calls) => {
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.equal(view.queryByText(/Ride context:/), null, "no fixed-context explanation");
    // A typed stadium name has no map point yet: the form asks for the MAP confirmation and sends nothing.
    rtl.fireEvent.change(view.getByLabelText("Destination"), { target: { value: "CUSTOM" } });
    submitForm(view);
    await view.findByText(/Confirm the stadium on the map/);
    assert.equal(calls.length, 0, "no request is sent without a confirmed stadium");
  });
});

test("a Pick Me Up request asks no ride-type question, shows no public-map notice, and puts Current Location first", async () => {
  await withRequestPage({ search: "?context=GENERAL&shortcut=pick-me-up" }, async (view) => {
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.equal(view.queryByText(/visible on the public map/), null);
    const locate = view.getByRole("button", { name: "Use my current location" });
    const destination = view.getByLabelText(/Address or approved place|Where are you going\?/);
    assert.ok(
      locate.compareDocumentPosition(destination) & 4,
      "Current Location must come before the destination field",
    );
  });
});

test("a retired Split Gas request link opens the ordinary request with no role switch and no cash budget", async () => {
  await withRequestPage({ search: "?context=GENERAL&shortcut=split-gas" }, async (view) => {
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.equal(view.queryByRole("navigation", { name: "Split Gas role" }), null);
    assert.equal(
      view.queryByText(/Where are you going\?/),
      null,
      "the ordinary destination label applies",
    );
    assert.equal(
      view.getByRole("button", { name: "No cash offer" }).getAttribute("aria-pressed"),
      "true",
      "the budget starts with no cash offer",
    );
  });
});

test("a scoped GENERAL request does not ask the ride-type question again", async () => {
  await withRequestPage({ search: "?context=GENERAL" }, async (view) => {
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
  });
});

test("a persisted Match Day leg keeps MATCHDAY context and offers no context change on edit", async () => {
  const manage = ownerRequest({
    context: "MATCHDAY",
    matchDayLeg: "OFF_GAME",
    pickupPlaceId: "pitch-1",
    pickupLocation: { label: "North Pitch, 1 Road", latitude: 36.84, longitude: 10.2 },
  });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByLabelText("Select football pitch");
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.equal(
      view.queryByRole("navigation", { name: "Match Day direction" }),
      null,
      "direction is fixed",
    );
    assert.ok(view.getByText(/fixed once this Ride request is created/));
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(calls[0]?.body?.context, "MATCHDAY");
  });
});

test("a legacy MATCHDAY request without a journey leg keeps its context on edit with no selector", async () => {
  const manage = ownerRequest({ context: "MATCHDAY", matchDayLeg: null });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByLabelText("Pickup area");
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(calls[0]?.body?.context, "MATCHDAY");
  });
});

test("a Match Day stadium pickup keeps the typed location private and sends the public area on its own", async () => {
  const stadium = { label: "Stade Olympique, Gate 4", latitude: 36.8065, longitude: 10.1815 };
  await withRequestPage(
    { search: "?context=MATCHDAY&shortcut=match-day", searchResults: [stadium] },
    async (view, calls) => {
      clickButton(view, "Off The Game");
      clickButton(view, "Stadium");
      const stadiumField = view.getByLabelText("Stadium name or location") as HTMLInputElement;
      rtl.fireEvent.change(stadiumField, { target: { value: "Stade Olympique" } });
      rtl.fireEvent.change(view.getByLabelText("Pickup area"), { target: { value: "Rades" } });
      // Typing alone is not a confirmed point: the page sends nothing, and the public area is untouched.
      submitBlocked(view, calls);
      assert.equal(
        (view.getByLabelText("Pickup area") as HTMLInputElement).value,
        "Rades",
        "typing the stadium never overwrites the public area",
      );

      // MAP opens the existing picker for the stadium pickup, the first MAP in the form.
      rtl.fireEvent.click(view.getAllByRole("button", { name: "MAP" })[0] as HTMLElement);
      // The private picker's search starts empty, so the owner enters the search text explicitly.
      rtl.fireEvent.change(await view.findByLabelText("Address or place"), {
        target: { value: "Stade Olympique" },
      });
      rtl.fireEvent.click(await view.findByRole("button", { name: "Search" }));
      rtl.fireEvent.click(await view.findByRole("button", { name: stadium.label }));
      rtl.fireEvent.click(view.getByRole("button", { name: "Confirm location" }));

      await fillDestination(view);
      submitForm(view);
      await rtl.waitFor(() => {
        if (!calls.some((call) => call.path.endsWith("/api/v1/rides/requests")))
          throw new Error("no create request was sent");
      });
      const body = calls.find((call) => call.path.endsWith("/api/v1/rides/requests"))?.body;
      assert.equal(body?.pickupAreaLabel, "Rades", "the public area is its own value");
      assert.deepEqual(body?.pickupLocation, stadium, "the confirmed private point is sent");
      assert.doesNotMatch(
        JSON.stringify(body?.pickupAreaLabel ?? ""),
        /Stade Olympique/,
        "the exact stadium label never becomes the public area",
      );
    },
  );
});

test("editing a stored Off The Game pitch pickup restores its pitch control and blocks an unconfirmed stadium", async () => {
  const manage = ownerRequest({
    context: "MATCHDAY",
    matchDayLeg: "OFF_GAME",
    pickupPlaceId: "pitch-1",
    pickupLocation: { label: "North Pitch, 1 Road", latitude: 36.84, longitude: 10.2 },
    pickupAreaLabel: "Menzah",
  });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByLabelText("Select football pitch");
    assert.equal(
      view.getByRole("button", { name: "HOOMA Pitches" }).getAttribute("aria-pressed"),
      "true",
    );
    clickButton(view, "Stadium");
    assert.equal(view.queryByLabelText("Select football pitch"), null);
    // The stale pitch reference and point are gone; a stadium pickup needs its MAP confirmation first.
    submitForm(view);
    await view.findByText(/Confirm the stadium pickup on the map/);
    assert.equal(calls.length, 0, "no stale pitch reference or unconfirmed stadium is sent");
  });
});

test("HOOMA Places offers published Events as its destination and sends the Event reference", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=hooma-places" },
    async (view, calls) => {
      clickButton(view, "Published event");
      const select = (await view.findByLabelText("Published event")) as HTMLSelectElement;
      await view.findByRole("option", { name: /Derby Night/ });
      rtl.fireEvent.change(select, { target: { value: watchEvent.id } });
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.destination, { type: "EVENT", eventId: watchEvent.id });
      assert.equal(calls[0]?.body?.endpointPolicy, "HOOMA_PLACE_DESTINATION");
    },
  );
});

test("Create another from a Pick Me Up request keeps the shortcut and starts with no confirmed pickup", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: { fix: firstFix } },
    async (view, calls) => {
      clickButton(view, "Use my current location");
      await view.findByRole("button", { name: "Confirm this pickup point" });
      await fillDestination(view);
      await confirmCurrentLocation(view);
      submitForm(view);
      await waitForRequest(calls);
      const link = await view.findByRole("link", { name: "Create another" });
      const target = new URL(link.getAttribute("href") ?? "", "http://localhost");
      assert.equal(target.pathname, "/rides/request");
      assert.equal(target.searchParams.get("shortcut"), "pick-me-up");
      assert.equal(target.searchParams.get("context"), "GENERAL");
    },
  );
  // The link opens a new form: no confirmed or pending pickup carries over, so nothing can be sent.
  await withRequestPage({ search: "?context=GENERAL&shortcut=pick-me-up" }, async (view, calls) => {
    await view.findByRole("button", { name: "Use my current location" });
    assert.equal(view.queryByText(/Pickup point confirmed/), null);
    assert.equal(view.queryByRole("button", { name: "Confirm this pickup point" }), null);
    submitBlocked(view, calls);
  });
});

test("an approved place chosen in the address field keeps its canonical reference", async () => {
  await withRequestPage({ search: "?context=GENERAL" }, async (view, calls) => {
    const input = (await view.findByLabelText(
      /Address or approved place|Where are you going\?/,
    )) as HTMLInputElement;
    rtl.fireEvent.focusIn(input);
    rtl.fireEvent.click(await view.findByRole("button", { name: /Cafe Thirteen/ }));
    assert.match(input.value, /Cafe Thirteen/);
    submitForm(view);
    await waitForRequest(calls);
    assert.deepEqual(calls[0]?.body?.destination, { type: "PLACE", placeId: "place-1" });
  });
});

test("editing the selected place text clears its canonical reference and sends an ordinary address", async () => {
  await withRequestPage({ search: "?context=GENERAL" }, async (view, calls) => {
    const input = (await view.findByLabelText(
      /Address or approved place|Where are you going\?/,
    )) as HTMLInputElement;
    rtl.fireEvent.focusIn(input);
    rtl.fireEvent.click(await view.findByRole("button", { name: /Cafe Thirteen/ }));
    rtl.fireEvent.change(input, { target: { value: "Ariana market" } });
    submitForm(view);
    await waitForRequest(calls);
    assert.deepEqual(calls[0]?.body?.destination, {
      type: "CUSTOM",
      customDestinationLabel: "Ariana market",
    });
  });
});

/** Node.DOCUMENT_POSITION_FOLLOWING: a node that comes after this one in document order. */
/** An edit loads its stored request first, so the replacement control appears after a render. */
async function replaceCurrentLocationButton(view: View): Promise<string> {
  await view.findByRole("button", { name: "Use my current location again" });
  return "Use my current location again";
}

const pickMeUpEdit = {
  context: "GENERAL",
  endpointPolicy: "CURRENT_LOCATION_PICKUP",
  pickupAreaLabel: "Current location",
  pickupLocation: {
    label: "Current location",
    latitude: firstFix.latitude,
    longitude: firstFix.longitude,
  },
};

test("editing a Pick Me Up request shows its stored point, and an unrelated edit sends no pickup or policy", async () => {
  const manage = ownerRequest(pickMeUpEdit);
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByText("PICKUP — CURRENT LOCATION");
    assert.ok(view.getByRole("button", { name: "Use my current location again" }));
    assert.equal(view.queryByLabelText("Pickup area"), null);
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(
      "pickupLocation" in (calls[0]?.body ?? {}),
      false,
      "the stored point is preserved",
    );
    assert.equal(
      "endpointPolicy" in (calls[0]?.body ?? {}),
      false,
      "the policy is never sent on edit",
    );
  });
});

test("a Pick Me Up pickup is replaced on edit only by a fresh acquisition that is confirmed", async () => {
  const manage = ownerRequest(pickMeUpEdit);
  await withRequestPage(
    { search: "", requestId: "req-1", manage, geolocation: "manual" },
    async (view, calls) => {
      clickButton(view, await replaceCurrentLocationButton(view));
      resolveFix(view, 0, secondFix);
      await view.findByRole("button", { name: "Confirm this pickup point" });
      submitBlocked(view, calls);

      await confirmCurrentLocation(view);
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.pickupLocation, {
        label: "Current location",
        latitude: secondFix.latitude,
        longitude: secondFix.longitude,
      });
    },
  );
});

test("a failed re-acquisition on edit keeps the stored Pick Me Up point", async () => {
  const manage = ownerRequest(pickMeUpEdit);
  await withRequestPage(
    { search: "", requestId: "req-1", manage, geolocation: "manual" },
    async (view, calls) => {
      clickButton(view, await replaceCurrentLocationButton(view));
      failFix(view, 0, 1);
      await view.findByRole("alert");
      submitForm(view);
      await waitForRequest(calls);
      assert.equal("pickupLocation" in (calls[0]?.body ?? {}), false);
    },
  );
});

test("editing a HOOMA Places pickup keeps its direction fixed and sends neither pickup nor policy", async () => {
  const manage = ownerRequest({
    context: "GENERAL",
    endpointPolicy: "HOOMA_PLACE_PICKUP",
    pickupPlaceId: approvedPlace.id,
    pickupAreaLabel: approvedPlace.name,
    pickupLocation: {
      label: approvedPlace.name,
      latitude: approvedPlace.latitude,
      longitude: approvedPlace.longitude,
    },
  });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByText("PICK UP FROM HOOMA PLACES");
    assert.equal(view.queryByRole("radiogroup", { name: "HOOMA Places direction" }), null);
    view.getByText("Pick Up From HOOMA Places", { selector: "strong" });
    submitForm(view);
    await waitForRequest(calls);
    assert.equal("pickupLocation" in (calls[0]?.body ?? {}), false);
    assert.equal("endpointPolicy" in (calls[0]?.body ?? {}), false);
  });
});

const hoomaPlaceDestinationEdit = {
  context: "GENERAL",
  endpointPolicy: "HOOMA_PLACE_DESTINATION",
  destination: {
    type: "PLACE",
    placeId: approvedPlace.id,
    name: approvedPlace.name,
    city: approvedPlace.city,
    houma: approvedPlace.houma,
    address: approvedPlace.address,
    latitude: approvedPlace.latitude,
    longitude: approvedPlace.longitude,
    status: "APPROVED",
  },
  pickupAreaLabel: "Menzah",
  pickupLocation: null,
};

test("editing a HOOMA Places destination keeps Ride To fixed and sends neither pickup nor policy", async () => {
  const manage = ownerRequest(hoomaPlaceDestinationEdit);
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByText("RIDE TO HOOMA PLACES");
    assert.equal(view.queryByRole("navigation", { name: "HOOMA Places direction" }), null);
    view.getByText("Ride To HOOMA Places", { selector: "strong" });
    submitForm(view);
    await waitForRequest(calls);
    assert.equal("pickupLocation" in (calls[0]?.body ?? {}), false);
    assert.equal("endpointPolicy" in (calls[0]?.body ?? {}), false);
    assert.deepEqual(calls[0]?.body?.destination, { type: "PLACE", placeId: approvedPlace.id });
  });
});

test("a server refusal on a HOOMA Places edit is shown and the stored destination stays in the form", async () => {
  const manage = ownerRequest(hoomaPlaceDestinationEdit);
  await withRequestPage(
    {
      search: "",
      requestId: "req-1",
      manage,
      patchError: {
        status: 400,
        code: "RIDE_HOOMA_PLACE_DESTINATION_NOT_ELIGIBLE",
        message:
          "A Ride To HOOMA Places destination must be an approved HOOMA place or a published Event",
      },
    },
    async (view, calls) => {
      await view.findByText("RIDE TO HOOMA PLACES");
      submitForm(view);
      await view.findByText(/must be an approved HOOMA place or a published Event/);
      assert.equal(calls.length, 1, "the refused save was sent once and not retried");
      assert.equal(
        view.getByRole("button", { name: "Save Ride request" }).hasAttribute("disabled"),
        false,
      );
    },
  );
});

test("a Pick Me Up replacement refused by the server keeps the request unchanged and shows the refusal", async () => {
  const manage = ownerRequest(pickMeUpEdit);
  await withRequestPage(
    {
      search: "",
      requestId: "req-1",
      manage,
      geolocation: "manual",
      patchError: {
        status: 400,
        code: "RIDE_CURRENT_LOCATION_PICKUP_REQUIRED",
        message:
          "A Pick Me Up pickup must be the requester's current location with map coordinates",
      },
    },
    async (view, calls) => {
      clickButton(view, await replaceCurrentLocationButton(view));
      resolveFix(view, 0, secondFix);
      await confirmCurrentLocation(view);
      submitForm(view);
      await view.findByText(/current location with map coordinates/);
      assert.equal(calls.length, 1);
      assert.deepEqual(calls[0]?.body?.pickupLocation, {
        label: "Current location",
        latitude: secondFix.latitude,
        longitude: secondFix.longitude,
      });
    },
  );
});

test("a timed-out re-acquisition on a Pick Me Up edit shows its own message and keeps the stored point", async () => {
  const manage = ownerRequest(pickMeUpEdit);
  await withRequestPage(
    { search: "", requestId: "req-1", manage, geolocation: "manual" },
    async (view, calls) => {
      clickButton(view, await replaceCurrentLocationButton(view));
      failFix(view, 0, 3);
      await view.findByText(/took too long/);
      submitForm(view);
      await waitForRequest(calls);
      assert.equal("pickupLocation" in (calls[0]?.body ?? {}), false, "the stored point is kept");
    },
  );
});

const DOCUMENT_POSITION_FOLLOWING = 4;

test("specialized journeys name themselves and drop the generic TRIP heading", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view) => {
    assert.equal(view.getByRole("link", { name: "Drive" }).getAttribute("href"), "/rides");
    assert.equal(view.queryByText("TRIP"), null, "Match Day has no generic TRIP heading");
    assert.ok(view.getByText("TO THE GAME"));
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
  });
  await withRequestPage({ search: "?context=GENERAL&shortcut=hooma-places" }, async (view) => {
    assert.equal(view.getByRole("link", { name: "Drive" }).getAttribute("href"), "/rides");
    assert.equal(view.queryByText("TRIP"), null, "HOOMA Places has no generic TRIP heading");
    assert.ok(view.getByText("RIDE TO HOOMA PLACES"));
  });
  await withRequestPage({ search: "?context=GENERAL&shortcut=pick-me-up" }, async (view) => {
    assert.equal(view.getByRole("link", { name: "Drive" }).getAttribute("href"), "/rides");
    assert.equal(view.queryByText("TRIP"), null, "Pick Me Up has no generic TRIP heading");
    assert.ok(view.getByText("PICKUP — CURRENT LOCATION"));
  });
});

test("an ordinary Ride request has no generic TRIP heading and lists its pickup area before the destination", async () => {
  await withRequestPage({ search: "?context=GENERAL" }, async (view) => {
    assert.equal(view.queryByText("TRIP"), null);
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    const pickupArea = view.getByLabelText("Pickup area");
    const destination = view.getByLabelText(/Address or approved place|Where are you going\?/);
    assert.ok(
      pickupArea.compareDocumentPosition(destination) & DOCUMENT_POSITION_FOLLOWING,
      "pickup area precedes the destination",
    );
  });
});

test("Off The Game lists its pickup venue before the ordinary destination; Stadium pickup uses the address field with MAP", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view) => {
    clickButton(view, "Off The Game");
    const venue = view.getByRole("navigation", { name: "Off The Game pickup" });
    const destination = view.getByLabelText(/Address or approved place|Where are you going\?/);
    assert.ok(
      venue.compareDocumentPosition(destination) & DOCUMENT_POSITION_FOLLOWING,
      "the pickup venue precedes the destination",
    );
    clickButton(view, "Stadium");
    view.getByLabelText("Stadium name or location");
    view.getByLabelText("Pickup area");
    assert.ok(
      view.getAllByRole("button", { name: "MAP" }).length >= 2,
      "the stadium pickup and the destination each offer MAP",
    );
  });
});

test("only the public destination picker describes selected points; the Stadium pickup picker never offers address lookup", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view) => {
    clickButton(view, "Off The Game");
    clickButton(view, "Stadium");
    const lookup = "Look up address for selected point";
    const automatic = "Look up addresses automatically as I move the point";

    rtl.fireEvent.click(view.getAllByRole("button", { name: "MAP" })[0] as HTMLElement);
    await view.findByLabelText("Address or place");
    assert.equal(view.queryByRole("button", { name: lookup }), null, "private pickup: no lookup");
    assert.equal(view.queryByLabelText(automatic), null);
    rtl.fireEvent.click(view.getByRole("button", { name: "Cancel" }));

    rtl.fireEvent.click(view.getAllByRole("button", { name: "MAP" })[1] as HTMLElement);
    await view.findByRole("button", { name: lookup });
    assert.equal((view.getByLabelText(automatic) as HTMLInputElement).checked, true);
  });
});

test("a rapid repeated submit sends one create request", async () => {
  await withRequestPage({ search: "?context=GENERAL" }, async (view, calls) => {
    await fillDestination(view);
    submitForm(view);
    submitForm(view);
    await rtl.waitFor(() => {
      if (!calls.some((call) => call.path.endsWith("/api/v1/rides/requests")))
        throw new Error("no create request was sent");
    });
    await new Promise((resolve) => setTimeout(resolve, 50));
    const creates = calls.filter((call) => call.path.endsWith("/api/v1/rides/requests"));
    assert.equal(creates.length, 1, "a second submit while saving must not write again");
  });
});

test("reselecting the active HOOMA Places option keeps the chosen approved place", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=hooma-places" },
    async (view, calls) => {
      const select = (await view.findByLabelText("Approved place")) as HTMLSelectElement;
      await view.findByRole("option", { name: new RegExp(approvedPlace.name) });
      rtl.fireEvent.change(select, { target: { value: approvedPlace.id } });
      clickButton(view, "Approved place");
      assert.equal(
        (view.getByLabelText("Approved place") as HTMLSelectElement).value,
        approvedPlace.id,
        "choosing the active option must not clear the place",
      );
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.destination, { type: "PLACE", placeId: approvedPlace.id });
    },
  );
});

test("reselecting the active Match Day direction keeps the typed stadium venue", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view) => {
    rtl.fireEvent.change(await view.findByLabelText("Destination"), {
      target: { value: "CUSTOM" },
    });
    const stadium = (await view.findByLabelText("Stadium name or location")) as HTMLInputElement;
    rtl.fireEvent.change(stadium, { target: { value: "Stade Olympique" } });
    clickButton(view, "To The Game");
    assert.equal(
      (view.getByLabelText("Stadium name or location") as HTMLInputElement).value,
      "Stade Olympique",
      "choosing the active direction must not clear the stadium",
    );
  });
});

test("a real venue switch clears only the venue and keeps the note and passenger count", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view) => {
    rtl.fireEvent.change(await view.findByLabelText("Note"), {
      target: { value: "Meet at gate B" },
    });
    rtl.fireEvent.change(view.getByLabelText("Passengers"), { target: { value: "2" } });
    rtl.fireEvent.change(view.getByLabelText("Destination"), { target: { value: "CUSTOM" } });
    rtl.fireEvent.change(await view.findByLabelText("Stadium name or location"), {
      target: { value: "Stade Olympique" },
    });
    rtl.fireEvent.change(view.getByLabelText("Destination"), { target: { value: "PLACE" } });
    assert.equal(
      view.queryByLabelText("Stadium name or location"),
      null,
      "the stadium text belonged to the replaced venue and is gone with it",
    );
    assert.equal((view.getByLabelText("Note") as HTMLInputElement).value, "Meet at gate B");
    assert.equal((view.getByLabelText("Passengers") as HTMLInputElement).value, "2");
  });
});

test("a Match Day To The Game request starts on HOOMA Pitches on its first render", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view) => {
    await view.findByLabelText("Select football pitch");
    assert.equal((view.getByLabelText("Destination") as HTMLSelectElement).value, "PLACE");
    assert.equal(view.queryByLabelText("Stadium name or location"), null);
  });
});

test("a stored To The Game stadium keeps its direction and venue over the create defaults", async () => {
  const manage = ownerRequest({
    context: "MATCHDAY",
    matchDayLeg: "TO_GAME",
    destination: { type: "CUSTOM", label: "Stade Olympique" },
  });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view) => {
    await view.findByText("TO THE GAME");
    assert.equal((view.getByLabelText("Destination") as HTMLSelectElement).value, "CUSTOM");
    assert.equal(
      (view.getByLabelText("Stadium name or location") as HTMLInputElement).value,
      "Stade Olympique",
    );
    assert.equal(view.queryByLabelText("Select football pitch"), null);
  });
});

const hoomaA = { id: "c-1", name: "Lac HOOMA" };
const hoomaB = { id: "c-2", name: "Ariana HOOMA" };

/** The visible save error, which repeats the audience note when a community choice is blocked. */
function errorText(view: View): string {
  return view.container.querySelector("p.error")?.textContent ?? "";
}

function errorNote(view: View): string {
  return view.container.querySelector("#ride-audience-help")?.textContent ?? "";
}

/** Waits until a community choice has loaded its memberships and can be selected. */
async function waitForCommunityChoice(view: View, name: string) {
  await rtl.waitFor(() => {
    if ((view.getByRole("option", { name }) as HTMLOptionElement).disabled)
      throw new Error(`${name} is still unavailable`);
  });
}

function chooseShareWith(view: View, value: "GLOBAL" | "ONE" | "ALL_CURRENT") {
  rtl.fireEvent.change(view.getByLabelText("Share with"), { target: { value } });
}

test("Share with sends exactly the Everyone, one HOOMA and all-HOOMAs payloads", async () => {
  await withRequestPage(
    {
      search: "?context=GENERAL",
      session: { status: 200, body: { communities: [hoomaA, hoomaB] } },
    },
    async (view, calls) => {
      await fillDestination(view);
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.audience, { scope: "GLOBAL" });
    },
  );

  await withRequestPage(
    {
      search: "?context=GENERAL",
      session: { status: 200, body: { communities: [hoomaA, hoomaB] } },
    },
    async (view, calls) => {
      await fillDestination(view);
      await waitForCommunityChoice(view, "One of my HOOMAs");
      assert.equal(
        view.queryByLabelText("Choose one HOOMA"),
        null,
        "no picker before One is chosen",
      );
      chooseShareWith(view, "ONE");
      const picker = view.getByLabelText("Choose one HOOMA") as HTMLSelectElement;
      assert.equal(picker.value, "", "no HOOMA is substituted for the owner");
      submitForm(view);
      assert.equal(calls.length, 0, "an empty HOOMA choice blocks the write");
      assert.match(errorText(view), /Choose one HOOMA before saving/);
      rtl.fireEvent.change(picker, { target: { value: hoomaB.id } });
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.audience, {
        scope: "COMMUNITY",
        selection: "ONE",
        communityId: hoomaB.id,
      });
    },
  );

  await withRequestPage(
    {
      search: "?context=GENERAL",
      session: { status: 200, body: { communities: [hoomaA, hoomaB] } },
    },
    async (view, calls) => {
      await fillDestination(view);
      await waitForCommunityChoice(view, "All my HOOMAs");
      chooseShareWith(view, "ALL_CURRENT");
      assert.equal(view.queryByLabelText("Choose one HOOMA"), null, "All shows no picker");
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.audience, { scope: "COMMUNITY", selection: "ALL_CURRENT" });
    },
  );
});

test("a failed HOOMA lookup blocks a community audience with no public write and keeps Everyone explicit", async () => {
  await withRequestPage(
    { search: "?context=GENERAL", session: { status: 500, body: null } },
    async (view, calls) => {
      await fillDestination(view);
      await rtl.waitFor(() => {
        if (!/could not be loaded/.test(errorNote(view)))
          throw new Error("lookup failure not shown");
      });
      assert.equal(
        (view.getByRole("option", { name: "All my HOOMAs" }) as HTMLOptionElement).disabled,
        true,
      );
      // A forced change to a community choice must still be refused by the submit guard, not only by a label.
      chooseShareWith(view, "ALL_CURRENT");
      submitForm(view);
      assert.equal(calls.length, 0, "no request may be sent while the community lookup has failed");
      assert.match(errorText(view), /Choose Everyone/);
      chooseShareWith(view, "GLOBAL");
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.audience, { scope: "GLOBAL" });
    },
  );
});

test("a saved community audience survives a failed lookup: a note-only edit omits the audience", async () => {
  const manage = ownerRequest({
    audience: { scope: "COMMUNITY", communities: [hoomaA] },
  });
  await withRequestPage(
    { search: "", requestId: "req-1", manage, session: { status: 500, body: null } },
    async (view, calls) => {
      await view.findByText(/Lac HOOMA/);
      assert.equal(view.queryByText(/Current saved audience: Everyone/), null);
      rtl.fireEvent.change(view.getByLabelText("Note"), { target: { value: "Bring a helmet" } });
      submitForm(view);
      await waitForRequest(calls);
      assert.equal(
        "audience" in (calls[0]?.body ?? {}),
        false,
        "no audience is written on a note edit",
      );
      assert.equal(calls[0]?.body?.note, "Bring a helmet");
    },
  );
});

test("a chosen HOOMA that is no longer eligible is cleared and never replaced by another", async () => {
  const manage = ownerRequest({
    audience: { scope: "COMMUNITY", communities: [hoomaA] },
  });
  await withRequestPage(
    {
      search: "",
      requestId: "req-1",
      manage,
      session: { status: 200, body: { communities: [hoomaB] } },
    },
    async (view, calls) => {
      await waitForCommunityChoice(view, "One of my HOOMAs");
      chooseShareWith(view, "ONE");
      const picker = view.getByLabelText("Choose one HOOMA") as HTMLSelectElement;
      assert.equal(picker.value, "", "the ineligible HOOMA is not pre-selected");
      submitForm(view);
      assert.equal(calls.length, 0, "no write under One until an eligible HOOMA is chosen");
      rtl.fireEvent.change(picker, { target: { value: hoomaB.id } });
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.audience, {
        scope: "COMMUNITY",
        selection: "ONE",
        communityId: hoomaB.id,
      });
    },
  );
});

const savedStadium = { label: "Stade Olympique, Gate 4", latitude: 36.8065, longitude: 10.1815 };

test("a confirmed Stadium pickup opens its private picker with an empty search, and Cancel keeps the saved point", async () => {
  const manage = ownerRequest({
    context: "MATCHDAY",
    matchDayLeg: "OFF_GAME",
    pickupLocation: savedStadium,
    pickupAreaLabel: "Rades",
  });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByLabelText("Stadium name or location");
    assert.equal(
      (view.getByLabelText("Stadium name or location") as HTMLInputElement).value,
      savedStadium.label,
      "the saved description stays visible as the point's description",
    );
    rtl.fireEvent.click(view.getAllByRole("button", { name: "MAP" })[0] as HTMLElement);
    await view.findByLabelText("Address or place");
    assert.equal(
      (view.getByLabelText("Address or place") as HTMLInputElement).value,
      "",
      "the private search starts empty, not with the saved description",
    );
    assert.equal(calls.length, 0, "opening the picker writes nothing");
    rtl.fireEvent.click(view.getByRole("button", { name: "Cancel" }));
    assert.equal(
      (view.getByLabelText("Stadium name or location") as HTMLInputElement).value,
      savedStadium.label,
    );
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(
      "pickupLocation" in (calls[0]?.body ?? {}),
      false,
      "a cancelled picker keeps the previously saved point",
    );
  });
});

test("a saved two-HOOMA request opens with no implicit community choice: One starts blank and only an explicit pick is written", async () => {
  const manage = ownerRequest({
    audience: { scope: "COMMUNITY", communities: [hoomaA, hoomaB] },
  });
  await withRequestPage(
    {
      search: "",
      requestId: "req-1",
      manage,
      session: { status: 200, body: { communities: [hoomaA, hoomaB] } },
    },
    async (view, calls) => {
      await waitForCommunityChoice(view, "One of my HOOMAs");
      chooseShareWith(view, "ONE");
      const picker = view.getByLabelText("Choose one HOOMA") as HTMLSelectElement;
      assert.equal(picker.value, "", "the first saved HOOMA is not pre-selected");
      submitForm(view);
      assert.equal(calls.length, 0, "no PATCH before the owner picks a HOOMA");
      rtl.fireEvent.change(picker, { target: { value: hoomaB.id } });
      submitForm(view);
      await waitForRequest(calls);
      const patches = calls.filter((call) => call.method === "PATCH");
      assert.equal(patches.length, 1, "exactly one update is sent");
      assert.deepEqual(patches[0]?.body?.audience, {
        scope: "COMMUNITY",
        selection: "ONE",
        communityId: hoomaB.id,
      });
    },
  );
});

for (const [label, fix, stale] of [
  ["out-of-range coordinates", { ...firstFix, latitude: 91 }, false],
  ["a pre-request timestamp", firstFix, true],
] as const) {
  test(`Pick Me Up refuses ${label} through the canonical device session`, async () => {
    await withRequestPage(
      { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: "manual" },
      async (view) => {
        clickButton(view, "Use my current location");
        resolveFix(view, 0, fix, stale ? Date.now() - 60_000 : Date.now());
        await view.findByRole("alert");
        assert.equal(view.queryByRole("button", { name: "Confirm this pickup point" }), null);
      },
    );
  });
}

test("permission revocation withdraws an unconfirmed device pickup without changing a saved edit point", async () => {
  const saved = { label: "Saved private pickup", latitude: 36.8, longitude: 10.2 };
  await withRequestPage(
    {
      search: "",
      requestId: "req-1",
      manage: ownerRequest({
        context: "GENERAL",
        endpointPolicy: "CURRENT_LOCATION_PICKUP",
        pickupLocation: saved,
      }),
      geolocation: "manual",
    },
    async (view, calls) => {
      clickButton(view, await replaceCurrentLocationButton(view));
      resolveFix(view, 0, secondFix);
      await view.findByRole("button", { name: "Confirm this pickup point" });
      await rtl.act(async () => view.changePermission("denied"));
      await view.findByRole("alert");
      assert.equal(view.queryByRole("button", { name: "Confirm this pickup point" }), null);
      submitForm(view);
      await waitForRequest(calls);
      assert.equal(
        calls[0]?.body?.pickupLocation,
        undefined,
        "revocation must not overwrite the saved private point",
      );
    },
  );
});

// Stage 0 rendered payload pins: the complete key set the page sends per shortcut, create and edit.
// They sit on the shared harness above so the engine extraction cannot change the wire contract.
const REQUEST_BASE_KEYS = [
  "audience",
  "compensationTerms",
  "context",
  "desiredDepartureAt",
  "destination",
  "expiresAt",
  "note",
  "passengerCount",
  "pickupAreaLabel",
  "pickupLocation",
];
const sortedKeys = (body: Record<string, unknown> | null | undefined) =>
  Object.keys(body ?? {}).sort();

test("PIN ordinary create: exact key set, no matchDayLeg and no endpointPolicy", async () => {
  await withRequestPage({ search: "?context=GENERAL" }, async (view, calls) => {
    await fillDestination(view);
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(calls[0]?.method, "POST");
    assert.deepEqual(sortedKeys(calls[0]?.body), REQUEST_BASE_KEYS);
    assert.equal(calls[0]?.body?.context, "GENERAL");
    assert.deepEqual(calls[0]?.body?.audience, { scope: "GLOBAL" });
  });
});

test("PIN match-day create: MATCHDAY context, TO_GAME leg, no endpointPolicy", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view, calls) => {
    const select = (await view.findByLabelText("Select football pitch")) as HTMLSelectElement;
    await view.findByRole("option", { name: new RegExp(pitchPlace.name) });
    rtl.fireEvent.change(select, { target: { value: pitchPlace.id } });
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(calls[0]?.method, "POST");
    assert.deepEqual(sortedKeys(calls[0]?.body), [...REQUEST_BASE_KEYS, "matchDayLeg"].sort());
    assert.equal(calls[0]?.body?.context, "MATCHDAY");
    assert.equal(calls[0]?.body?.matchDayLeg, "TO_GAME");
    assert.equal("endpointPolicy" in (calls[0]?.body ?? {}), false);
  });
});

test("PIN hooma-places create: destination policy and exact key set", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=hooma-places" },
    async (view, calls) => {
      const select = (await view.findByLabelText("Approved place")) as HTMLSelectElement;
      await view.findByRole("option", { name: new RegExp(approvedPlace.name) });
      rtl.fireEvent.change(select, { target: { value: approvedPlace.id } });
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(sortedKeys(calls[0]?.body), [...REQUEST_BASE_KEYS, "endpointPolicy"].sort());
      assert.equal(calls[0]?.body?.endpointPolicy, "HOOMA_PLACE_DESTINATION");
      assert.deepEqual(calls[0]?.body?.destination, { type: "PLACE", placeId: approvedPlace.id });
    },
  );
});

test("PIN pick-me-up create: current-location policy and exact key set", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: { fix: firstFix } },
    async (view, calls) => {
      clickButton(view, "Use my current location");
      await fillDestination(view);
      await confirmCurrentLocation(view);
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(sortedKeys(calls[0]?.body), [...REQUEST_BASE_KEYS, "endpointPolicy"].sort());
      assert.equal(calls[0]?.body?.endpointPolicy, "CURRENT_LOCATION_PICKUP");
      assert.equal(calls[0]?.body?.pickupAreaLabel, "Current location");
    },
  );
});

test("PIN ordinary edit: PATCH sends the base fields only, no pickup, policy, leg or audience", async () => {
  await withRequestPage(
    { search: "", requestId: "req-1", manage: ownerRequest() },
    async (view, calls) => {
      await view.findByLabelText("Note");
      rtl.fireEvent.change(view.getByLabelText("Note"), { target: { value: "Edited" } });
      submitForm(view);
      await waitForRequest(calls);
      assert.equal(calls[0]?.method, "PATCH");
      assert.deepEqual(
        sortedKeys(calls[0]?.body),
        REQUEST_BASE_KEYS.filter((key) => key !== "audience" && key !== "pickupLocation"),
      );
    },
  );
});

// Stage 0 rendered payload pins (remaining): Off The Game create and the specialised edits.
const REQUEST_EDIT_KEYS = REQUEST_BASE_KEYS.filter(
  (key) => key !== "audience" && key !== "pickupLocation",
);

test("PIN match-day Off The Game create: OFF_GAME leg, Event pickup reference, exact key set", async () => {
  await withRequestPage({ search: "?context=MATCHDAY&shortcut=match-day" }, async (view, calls) => {
    clickButton(view, "Off The Game");
    clickButton(view, "Watch football event");
    const eventSelect = (await view.findByLabelText("Watch football event")) as HTMLSelectElement;
    await view.findByRole("option", { name: /Derby Night/ });
    rtl.fireEvent.change(eventSelect, { target: { value: watchEvent.id } });
    await fillDestination(view);
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(calls[0]?.method, "POST");
    assert.deepEqual(sortedKeys(calls[0]?.body), [...REQUEST_BASE_KEYS, "matchDayLeg"].sort());
    assert.equal(calls[0]?.body?.context, "MATCHDAY");
    assert.equal(calls[0]?.body?.matchDayLeg, "OFF_GAME");
    assert.deepEqual(calls[0]?.body?.pickupLocation, { type: "EVENT", eventId: watchEvent.id });
    assert.equal("endpointPolicy" in (calls[0]?.body ?? {}), false);
  });
});

test("PIN match-day edit: PATCH keeps MATCHDAY and sends no leg, policy, pickup or audience", async () => {
  const manage = ownerRequest({
    context: "MATCHDAY",
    matchDayLeg: "OFF_GAME",
    pickupPlaceId: "pitch-1",
    pickupLocation: { label: "North Pitch, 1 Road", latitude: 36.84, longitude: 10.2 },
  });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByLabelText("Select football pitch");
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(calls[0]?.method, "PATCH");
    assert.deepEqual(sortedKeys(calls[0]?.body), REQUEST_EDIT_KEYS);
    assert.equal(calls[0]?.body?.context, "MATCHDAY");
  });
});

test("PIN hooma-places edits (pickup and destination): PATCH base fields only", async () => {
  const pickupEdit = ownerRequest({
    context: "GENERAL",
    endpointPolicy: "HOOMA_PLACE_PICKUP",
    pickupPlaceId: approvedPlace.id,
    pickupAreaLabel: approvedPlace.name,
    pickupLocation: {
      label: approvedPlace.name,
      latitude: approvedPlace.latitude,
      longitude: approvedPlace.longitude,
    },
  });
  await withRequestPage(
    { search: "", requestId: "req-1", manage: pickupEdit },
    async (view, calls) => {
      await view.findByText("PICK UP FROM HOOMA PLACES");
      submitForm(view);
      await waitForRequest(calls);
      assert.equal(calls[0]?.method, "PATCH");
      assert.deepEqual(sortedKeys(calls[0]?.body), REQUEST_EDIT_KEYS);
    },
  );
  await withRequestPage(
    { search: "", requestId: "req-1", manage: ownerRequest(hoomaPlaceDestinationEdit) },
    async (view, calls) => {
      await view.findByText("RIDE TO HOOMA PLACES");
      submitForm(view);
      await waitForRequest(calls);
      assert.equal(calls[0]?.method, "PATCH");
      assert.deepEqual(sortedKeys(calls[0]?.body), REQUEST_EDIT_KEYS);
    },
  );
});

test("PIN pick-me-up edit: unchanged point sends base fields only; a confirmed new point adds pickupLocation", async () => {
  await withRequestPage(
    { search: "", requestId: "req-1", manage: ownerRequest(pickMeUpEdit) },
    async (view, calls) => {
      await view.findByText("PICKUP — CURRENT LOCATION");
      submitForm(view);
      await waitForRequest(calls);
      assert.equal(calls[0]?.method, "PATCH");
      assert.deepEqual(sortedKeys(calls[0]?.body), REQUEST_EDIT_KEYS);
    },
  );
  await withRequestPage(
    {
      search: "",
      requestId: "req-1",
      manage: ownerRequest(pickMeUpEdit),
      geolocation: { fix: secondFix },
    },
    async (view, calls) => {
      await view.findByText("PICKUP — CURRENT LOCATION");
      clickButton(view, "Use my current location again");
      await confirmCurrentLocation(view);
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(sortedKeys(calls[0]?.body), [...REQUEST_EDIT_KEYS, "pickupLocation"].sort());
    },
  );
});
