import assert from "node:assert/strict";
import test from "node:test";

/**
 * Behavioural coverage for editing an Offer that has a canonical origin. The real edit page renders
 * in jsdom against a stubbed transport, and each assertion reads the PATCH body the page sends.
 * Testing Library is loaded only after the jsdom globals exist, as in the other component tests.
 */

import type * as RtlTypes from "@testing-library/react";

type Rtl = typeof RtlTypes;
type RecordedCall = {
  readonly method: string;
  readonly path: string;
  readonly body: Record<string, unknown> | null;
};

let rtl: Rtl;

const future = "2030-06-13T12:00:00.000Z";
const now = "2030-06-12T12:00:00.000Z";

/** An owner view of an Offer whose origin is the canonical Place with its map point. */
function ownerOffer(overrides: Record<string, unknown> = {}) {
  return {
    id: "offer-1",
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Stade Olympique" },
    customDestinationLocation: null,
    originAreaLabel: "Lac 2",
    originLocation: {
      label: "Origin venue, Public venue address",
      latitude: 36.801,
      longitude: 10.211,
    },
    originPlaceId: "place-1",
    originEventId: null,
    matchDayLeg: null,
    departureAt: future,
    totalSeats: 2,
    compensationTerms: { type: "FREE" },
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    waypoints: [],
    hasVehiclePhoto: false,
    acceptedSeats: 0,
    expiresAt: future,
    createdAt: now,
    updatedAt: now,
    driverUserId: "me",
    ...overrides,
  };
}

function transportRoutes(calls: RecordedCall[]) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const method = init?.method ?? "GET";
    const body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    if (method !== "GET") calls.push({ method, path: url.pathname, body });
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return Response.json(null);
    if (url.pathname.endsWith("/offer-1/manage")) return Response.json(ownerOffer());
    if (method === "PATCH" && url.pathname.endsWith("/offer-1"))
      return Response.json(ownerOffer(body ?? {}));
    return Response.json({ items: [], nextCursor: null });
  };
}

async function withOfferEditPage(
  run: (view: ReturnType<Rtl["render"]>, calls: RecordedCall[]) => Promise<void>,
) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides/offers/offer-1/edit",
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
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: { userAgent: "ride-offer-origin-test" },
  });
  globalThis.fetch = transportRoutes(calls) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    rtl = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { RideOfferCreatePage } =
      await import("../packages/frontend/src/rides/RideOfferCreatePage.tsx");
    const rendered = rtl.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(RideOfferCreatePage, { offerId: "offer-1" }),
      ),
    );
    try {
      await run(rendered, calls);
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

async function saveNoteEdit(view: ReturnType<Rtl["render"]>, note: string) {
  const textarea = (await view.findByLabelText("Note")) as HTMLTextAreaElement;
  rtl.fireEvent.change(textarea, { target: { value: note } });
  rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
}

test("editing an unrelated field keeps a canonical origin: the save does not send the origin", async () => {
  await withOfferEditPage(async (view, calls) => {
    await saveNoteEdit(view, "Changed the note only");
    await rtl.waitFor(() => {
      if (calls.length === 0) throw new Error("no save was sent");
    });
    const patch = calls.find((call) => call.method === "PATCH");
    assert.ok(patch, "the edit must be saved with PATCH");
    assert.equal(patch.body?.note, "Changed the note only");
    assert.equal(
      "originLocation" in (patch.body ?? {}),
      false,
      "an unchanged origin must not be sent, so the canonical reference is kept",
    );
  });
});

test("an explicit origin change is sent, so the server replaces the origin", async () => {
  await withOfferEditPage(async (view, calls) => {
    await view.findByText(/Exact driver origin: Origin venue/);
    rtl.fireEvent.click(view.getByRole("button", { name: "Clear private location" }));
    rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
    await rtl.waitFor(() => {
      if (calls.length === 0) throw new Error("no save was sent");
    });
    const patch = calls.find((call) => call.method === "PATCH");
    assert.ok(patch, "the edit must be saved with PATCH");
    assert.equal(
      "originLocation" in (patch.body ?? {}),
      true,
      "an explicit origin change must be sent",
    );
    assert.equal(patch.body?.originLocation, null);
  });
});

test("PIN offer edit with an origin change sends the shared fields plus originLocation", async () => {
  await withOfferEditPage(async (view, calls) => {
    await view.findByText(/Exact driver origin: Origin venue/);
    rtl.fireEvent.click(view.getByRole("button", { name: "Clear private location" }));
    rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
    await rtl.waitFor(() => {
      if (calls.length === 0) throw new Error("no save was sent");
    });
    const patch = calls.find((call) => call.method === "PATCH");
    assert.deepEqual(Object.keys(patch?.body ?? {}).sort(), [
      "compensationTerms",
      "context",
      "departureAt",
      "destination",
      "note",
      "originAreaLabel",
      "originLocation",
      "totalSeats",
      "vehicleColor",
      "vehicleMake",
      "vehicleModel",
      "vehicleYear",
      "waypoints",
    ]);
  });
});
