import assert from "node:assert/strict";
import test from "node:test";

/**
 * Behavioural coverage for the Offer create page's shortcut presentation. The real page renders
 * in jsdom against a stubbed transport, so the assertions read what the user is shown.
 */

import type * as RtlTypes from "@testing-library/react";

type Rtl = typeof RtlTypes;
let rtl: Rtl;

type OfferWrite = {
  readonly method: string;
  readonly path: string;
  readonly body: { readonly compensationTerms?: unknown } | undefined;
};

const future = "2030-06-13T12:00:00.000Z";

/** The owner offer the server would read back for these compensation terms. */
function storedOffer(compensationTerms: unknown, overrides: Record<string, unknown> = {}) {
  return {
    id: "offer-1",
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Stade Olympique" },
    customDestinationLocation: null,
    originAreaLabel: "Lac 2",
    originLocation: null,
    departureAt: future,
    totalSeats: 2,
    compensationTerms,
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    waypoints: [],
    hasVehiclePhoto: false,
    createdAt: future,
    updatedAt: future,
    ...overrides,
  };
}

/**
 * A stateful stand-in for the Ride API: every write is recorded, a publish echoes the saved terms,
 * and a stored offer is read back through its manage route.
 */
function transportRoutes(writes: OfferWrite[], stored: unknown) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return Response.json(null);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    if (method !== "GET") writes.push({ method, path: url.pathname, body });
    if (method === "POST" && url.pathname === "/api/v1/rides/offers")
      return Response.json(storedOffer(body.compensationTerms));
    if (method === "PATCH") return Response.json(storedOffer(body.compensationTerms));
    if (stored && url.pathname.endsWith("/manage")) return Response.json(stored);
    return Response.json({ items: [], nextCursor: null });
  };
}

async function withOfferCreatePage(
  search: string,
  run: (view: ReturnType<Rtl["render"]>) => Promise<void>,
  options: {
    readonly offerId?: string;
    readonly writes?: OfferWrite[];
    readonly stored?: unknown;
  } = {},
) {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: `http://localhost/rides/offers/new${search}`,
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
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    writable: true,
    value: { userAgent: "ride-offer-shortcut-test" },
  });
  globalThis.fetch = transportRoutes(options.writes ?? [], options.stored ?? null) as typeof fetch;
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
        React.createElement(
          RideOfferCreatePage,
          options.offerId ? { offerId: options.offerId } : {},
        ),
      ),
    );
    try {
      await run(rendered);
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

test("an On My Way offer asks no ride-type question and shows its guidance", async () => {
  await withOfferCreatePage("?context=GENERAL&shortcut=on-my-way", async (view) => {
    assert.equal(view.getByRole("link", { name: "Drive" }).getAttribute("href"), "/rides");
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.ok(view.getByText(/You are already planning a journey/));
    assert.equal(view.queryByText(/visible on the public map/) !== null, true);
  });
});

test("a plain Offer entry is an ordinary GENERAL offer with no Matchday/Anywhere choice", async () => {
  await withOfferCreatePage("", async (view) => {
    assert.equal(view.getByRole("link", { name: "Drive" }).getAttribute("href"), "/rides");
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.equal(view.queryByText("TRIP"), null, "the ordinary offer has no generic TRIP heading");
    assert.ok(view.getByLabelText("Where are you leaving from?"));
  });
});

test("On My Way drops the generic TRIP heading and names its own origin and destination", async () => {
  await withOfferCreatePage("?context=GENERAL&shortcut=on-my-way", async (view) => {
    assert.equal(view.queryByText("TRIP"), null, "On My Way has no generic TRIP heading");
    const origin = view.getByLabelText("Where are you leaving from?");
    const destination = view.getByLabelText("Where are you going?");
    assert.ok(origin.compareDocumentPosition(destination) & 4, "origin precedes destination");
  });
});

async function fillOfferRoute(view: ReturnType<Rtl["render"]>) {
  rtl.fireEvent.change(view.getByLabelText("Where are you leaving from?"), {
    target: { value: "Lac 2" },
  });
  rtl.fireEvent.change(view.getByLabelText(/Address or approved place|Where are you going\?/), {
    target: { value: "Stade Olympique" },
  });
}

/** Publishes the form and returns the body of the single offer write it sent. */
/** The visible save error on the create form. */
function errorText(view: ReturnType<Rtl["render"]>): string {
  return view.container.querySelector("p.error")?.textContent ?? "";
}

async function publishOffer(view: ReturnType<Rtl["render"]>, writes: OfferWrite[]) {
  rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
  await rtl.waitFor(() => {
    if (!writes.some((write) => write.method === "POST")) throw new Error("no offer was published");
  });
  return writes.find((write) => write.method === "POST")?.body;
}

test("Share a Seat offers Free, Split Gas and Cash Offer; On My Way keeps Free ride and Charge cash", async () => {
  await withOfferCreatePage("", async (view) => {
    for (const name of ["Free", "Split Gas", "Cash Offer"]) view.getByRole("button", { name });
    assert.equal(view.queryByRole("button", { name: "Free ride" }), null);
  });
  await withOfferCreatePage("?context=GENERAL&shortcut=on-my-way", async (view) => {
    view.getByRole("button", { name: "Free ride" });
    view.getByRole("button", { name: "Charge cash" });
    assert.equal(view.queryByRole("button", { name: "Split Gas" }), null);
  });
});

test("a per-seat quote is never reinterpreted as a total: Split Gas clears it, reports the missing total, and submits the entered total while still selected", async () => {
  const writes: OfferWrite[] = [];
  await withOfferCreatePage(
    "?context=GENERAL",
    async (view) => {
      await fillOfferRoute(view);
      rtl.fireEvent.click(view.getByRole("button", { name: "Cash Offer" }));
      rtl.fireEvent.change(view.getByLabelText("Currency"), { target: { value: "USD" } });
      rtl.fireEvent.change(view.getByLabelText("Amount"), { target: { value: "20" } });
      assert.equal((view.getByLabelText("Charge") as HTMLSelectElement).value, "PER_SEAT");

      rtl.fireEvent.click(view.getByRole("button", { name: "Split Gas" }));
      assert.equal(
        (view.getByLabelText("Amount") as HTMLInputElement).value,
        "",
        "the per-seat amount is cleared",
      );
      assert.equal(
        (view.getByLabelText("Currency") as HTMLSelectElement).value,
        "USD",
        "the currency is kept",
      );
      assert.equal(view.queryByLabelText("Charge"), null, "a Split Gas total has no basis choice");

      rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
      await rtl.waitFor(() => {
        if (!/Enter a valid amount/.test(errorText(view)))
          throw new Error("no validation error yet");
      });
      assert.equal(writes.length, 0, "a blank Split Gas total sends no write");

      rtl.fireEvent.change(view.getByLabelText("Amount"), { target: { value: "50" } });
      rtl.fireEvent.click(view.getByRole("button", { name: "Split Gas" }));
      assert.equal(
        (view.getByLabelText("Amount") as HTMLInputElement).value,
        "50",
        "reselecting the active preset keeps the total",
      );

      const body = await publishOffer(view, writes);
      assert.deepEqual(body?.compensationTerms, {
        type: "CASH",
        amountMinor: 5000,
        currency: "USD",
        basis: "TOTAL",
      });
      assert.equal(
        writes.filter((write) => write.method === "POST").length,
        1,
        "exactly one offer is published",
      );
    },
    { writes },
  );
});

test("a fresh Cash Offer publishes its per-seat price in the chosen currency", async () => {
  const writes: OfferWrite[] = [];
  await withOfferCreatePage(
    "?context=GENERAL",
    async (view) => {
      await fillOfferRoute(view);
      rtl.fireEvent.click(view.getByRole("button", { name: "Cash Offer" }));
      rtl.fireEvent.change(view.getByLabelText("Currency"), { target: { value: "EUR" } });
      rtl.fireEvent.change(view.getByLabelText("Amount"), { target: { value: "12.5" } });
      const body = await publishOffer(view, writes);
      assert.deepEqual(body?.compensationTerms, {
        type: "CASH",
        amountMinor: 1250,
        currency: "EUR",
        basis: "PER_SEAT",
      });
    },
    { writes },
  );
});

test("Free after Split Gas clears the total and publishes only FREE", async () => {
  const writes: OfferWrite[] = [];
  await withOfferCreatePage(
    "?context=GENERAL",
    async (view) => {
      await fillOfferRoute(view);
      rtl.fireEvent.click(view.getByRole("button", { name: "Split Gas" }));
      rtl.fireEvent.change(view.getByLabelText("Amount"), { target: { value: "50" } });
      rtl.fireEvent.click(view.getByRole("button", { name: "Free" }));
      assert.equal(view.queryByLabelText("Amount"), null, "Free shows no amount");
      const body = await publishOffer(view, writes);
      assert.deepEqual(body?.compensationTerms, { type: "FREE" });
    },
    { writes },
  );
});

test("a saved offer reopens with its exact cash terms, and an unrelated edit keeps them", async () => {
  for (const terms of [
    { type: "CASH", amountMinor: 10500, currency: "TND", basis: "TOTAL" },
    { type: "CASH", amountMinor: 10500, currency: "TND", basis: "PER_SEAT" },
  ]) {
    const writes: OfferWrite[] = [];
    await withOfferCreatePage(
      "",
      async (view) => {
        await view.findByLabelText("Amount");
        // The field shows the same amount without trailing zeros; the edit below sends the exact minor units.
        assert.equal(Number((view.getByLabelText("Amount") as HTMLInputElement).value), 10.5);
        assert.equal(
          view.getByRole("button", { name: "Charge cash" }).getAttribute("aria-pressed"),
          "true",
        );
        assert.equal(view.queryByRole("button", { name: "Split Gas" }), null);
        assert.equal((view.getByLabelText("Charge") as HTMLSelectElement).value, terms.basis);
        rtl.fireEvent.change(view.getByLabelText("Note"), { target: { value: "Bring a cooler" } });
        rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
        await rtl.waitFor(() => {
          if (!writes.some((write) => write.method === "PATCH")) throw new Error("no edit sent");
        });
        assert.deepEqual(
          writes.find((write) => write.method === "PATCH")?.body.compensationTerms,
          terms,
        );
      },
      { offerId: "offer-1", writes, stored: storedOffer(terms, { note: null }) },
    );
  }
});

test("a retired Split Gas or Ride Services link opens the ordinary Share a Seat form", async () => {
  for (const shortcut of ["split-gas", "ride-services"]) {
    const writes: OfferWrite[] = [];
    await withOfferCreatePage(
      "?context=GENERAL&shortcut=" + shortcut,
      async (view) => {
        assert.equal(view.queryByRole("navigation", { name: "Split Gas role" }), null);
        assert.equal(view.queryByText("Offer transportation to people who need a ride."), null);
        view.getByLabelText("Where are you leaving from?");
        view.getByRole("button", { name: "Split Gas" });
        await fillOfferRoute(view);
        await publishOffer(view, writes);
        const createAnother = await view.findByRole("link", { name: "Create another" });
        assert.doesNotMatch(createAnother.getAttribute("href") ?? "", /shortcut=/);
      },
      { writes },
    );
  }
});

// Stage 0 rendered payload pins: the complete key set the offer page sends on create and edit.
const OFFER_SHARED_KEYS = [
  "compensationTerms",
  "context",
  "departureAt",
  "destination",
  "note",
  "originAreaLabel",
  "totalSeats",
  "vehicleColor",
  "vehicleMake",
  "vehicleModel",
  "vehicleYear",
  "waypoints",
];

for (const [name, search] of [
  ["Share a Seat", ""],
  ["On My Way", "?context=GENERAL&shortcut=on-my-way"],
] as const) {
  test(`PIN ${name} offer create: exact key set, GENERAL context, no matchDayLeg`, async () => {
    const writes: OfferWrite[] = [];
    await withOfferCreatePage(
      search,
      async (view) => {
        await fillOfferRoute(view);
        const body = (await publishOffer(view, writes)) as Record<string, unknown>;
        assert.deepEqual(Object.keys(body).sort(), [...OFFER_SHARED_KEYS, "originLocation"].sort());
        // registeredVehicleReviewedAt is undefined without a registered vehicle, so JSON omits it.
        assert.equal(body.context, "GENERAL");
        assert.equal("matchDayLeg" in body, false);
        assert.deepEqual(body.waypoints, []);
      },
      { writes },
    );
  });
}

test("PIN offer edit: PATCH sends the shared fields only, with no origin, review or leg", async () => {
  const writes: OfferWrite[] = [];
  await withOfferCreatePage(
    "",
    async (view) => {
      await view.findByLabelText("Note");
      rtl.fireEvent.change(view.getByLabelText("Note"), { target: { value: "Edited" } });
      rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
      await rtl.waitFor(() => {
        if (!writes.some((write) => write.method === "PATCH")) throw new Error("no edit sent");
      });
      const body = writes.find((write) => write.method === "PATCH")?.body as Record<
        string,
        unknown
      >;
      assert.deepEqual(Object.keys(body).sort(), OFFER_SHARED_KEYS);
    },
    { offerId: "offer-1", writes, stored: storedOffer({ type: "FREE" }) },
  );
});
