import assert from "node:assert/strict";
import test from "node:test";

/**
 * Behavioural coverage for the Ride request journey: Pick Me Up's current-device pickup, Watch and
 * published Event references, and editing a stored Match Day leg. The real page renders in jsdom
 * against a stubbed HTTP transport and device geolocation, so each assertion reads the request body
 * the page would send. Testing Library is loaded only after jsdom globals exist, as elsewhere here.
 */

import type * as RtlTypes from "@testing-library/react";

type Rtl = typeof RtlTypes;
type RecordedCall = {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown> | null;
};
type Geolocation =
  | {
      readonly fix: {
        readonly latitude: number;
        readonly longitude: number;
        readonly accuracy: number;
      };
    }
  | { readonly errorCode: number };
type View = ReturnType<Rtl["render"]> & { readonly geolocationCalls: PositionOptions[] };

let rtl: Rtl;

const now = "2030-06-12T12:00:00.000Z";
const future = "2030-06-13T12:00:00.000Z";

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

/** Stubs the HTTP surface the request page reads and records every write it makes. */
function transportRoutes(calls: RecordedCall[], manage: unknown) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    if (method !== "GET") calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return Response.json(null);
    if (url.pathname.endsWith("/api/public/v1/rides/requests"))
      return Response.json({ items: [], nextCursor: null });
    if (url.pathname.endsWith("/manage")) return Response.json(manage);
    if (url.pathname.endsWith("/api/public/v1/places")) return Response.json([]);
    if (url.pathname.endsWith("/api/public/v1/pitch"))
      return Response.json([{ place: pitchPlace }]);
    if (url.searchParams.get("type") === "WATCH")
      return Response.json({ items: [watchEvent], nextCursor: null });
    if (url.pathname.includes("/play/open-matches"))
      return Response.json({ items: [], nextCursor: null });
    if (method === "POST" && url.pathname.endsWith("/api/v1/rides/requests"))
      return Response.json(ownerRequest({ id: "req-new" }));
    if (method === "PATCH" && url.pathname.includes("/api/v1/rides/requests/"))
      return Response.json(ownerRequest());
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
  const geo = options.geolocation;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: {
      userAgent: "ride-journey-test",
      geolocation: {
        getCurrentPosition(
          success: (position: { coords: object }) => void,
          failure: (error: { code: number; message: string }) => void,
          positionOptions: PositionOptions,
        ) {
          geolocationCalls.push(positionOptions);
          if (geo && "fix" in geo) success({ coords: { ...geo.fix } });
          else if (geo) failure({ code: geo.errorCode, message: "" });
        },
      },
    },
  });
  globalThis.fetch = transportRoutes(calls, options.manage ?? null) as typeof fetch;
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
      await run(Object.assign(rendered, { geolocationCalls }), calls);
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
  const input = (await view.findByLabelText("Destination address or place")) as HTMLInputElement;
  rtl.fireEvent.change(input, { target: { value: "Stade Olympique" } });
}

async function waitForRequest(calls: RecordedCall[]) {
  await rtl.waitFor(() => {
    if (calls.length === 0) throw new Error("no request was sent");
  });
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

test("Pick Me Up stores nothing until the requester confirms the device position, then sends it as the private point", async () => {
  await withRequestPage(
    {
      search: "?context=GENERAL&shortcut=pick-me-up",
      geolocation: { fix: { latitude: 36.8, longitude: 10.18, accuracy: 12 } },
    },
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
      submitForm(view);
      await view.findByText(/Confirm your current location/);
      assert.equal(calls.length, 0, "an unconfirmed position is never sent");

      clickButton(view, "Confirm this pickup point");
      submitForm(view);
      await waitForRequest(calls);
      assert.deepEqual(calls[0]?.body?.pickupLocation, {
        label: "Current location",
        latitude: 36.8,
        longitude: 10.18,
      });
      assert.equal(calls[0]?.body?.pickupPlaceId, undefined);
    },
  );
});

test("Pick Me Up reports denied permission without storing a pickup", async () => {
  await withRequestPage(
    { search: "?context=GENERAL&shortcut=pick-me-up", geolocation: { errorCode: 1 } },
    async (view, calls) => {
      clickButton(view, "Use my current location");
      const alert = await view.findByRole("alert");
      assert.match(alert.textContent ?? "", /permission was denied/);
      assert.equal(view.queryByRole("button", { name: "Confirm this pickup point" }), null);
      assert.equal(calls.length, 0);
    },
  );
});

test("Pick Me Up keeps a timeout and an unavailable position as separate messages", async () => {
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
    assert.equal(view.queryByLabelText("HOOMA pitch"), null, "the pitch selector is replaced");

    await fillDestination(view);
    submitForm(view);
    await waitForRequest(calls);
    assert.deepEqual(calls[0]?.body?.pickupLocation, { type: "EVENT", eventId: watchEvent.id });
    assert.equal(calls[0]?.body?.matchDayLeg, "OFF_GAME");
  });
});

test("editing a stored Off The Game pitch pickup keeps the leg fixed and restores its pitch control", async () => {
  const manage = ownerRequest({
    context: "MATCHDAY",
    matchDayLeg: "OFF_GAME",
    pickupPlaceId: "pitch-1",
    pickupLocation: { label: "North Pitch, 1 Road", latitude: 36.84, longitude: 10.2 },
    pickupAreaLabel: "Menzah",
  });
  await withRequestPage({ search: "", requestId: "req-1", manage }, async (view, calls) => {
    await view.findByLabelText("HOOMA pitch");
    assert.equal(
      view.queryByRole("navigation", { name: "Match Day direction" }),
      null,
      "direction is fixed",
    );
    assert.ok(view.getByText(/fixed once this Ride request is created/));
    assert.equal(
      view.getByRole("button", { name: "HOOMA Pitches" }).getAttribute("aria-pressed"),
      "true",
    );

    // Choosing a stadium clears the stored pitch reference and its copied point.
    clickButton(view, "Stadium");
    assert.equal(view.queryByLabelText("HOOMA pitch"), null);
    submitForm(view);
    await waitForRequest(calls);
    assert.equal(calls[0]?.method, "PATCH");
    assert.equal(
      calls[0]?.body?.pickupLocation,
      null,
      "no stale pitch reference or point survives",
    );
    assert.equal(calls[0]?.body?.matchDayLeg, undefined, "the leg is never resent on edit");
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
    },
  );
});
