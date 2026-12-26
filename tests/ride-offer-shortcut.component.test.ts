import "./helpers/flow-dom.js";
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
  readonly body:
    { readonly compensationTerms?: unknown; readonly idempotencyKey?: unknown } | undefined;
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
function transportRoutes(writes: OfferWrite[], stored: unknown, savedVehicle: unknown) {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/api/public/v1/auth/session")) return Response.json(null);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    if (method !== "GET") writes.push({ method, path: url.pathname, body });
    if (method === "POST" && url.pathname === "/api/v1/rides/offers")
      return Response.json(storedOffer(body.compensationTerms));
    if (method === "PATCH") return Response.json(storedOffer(body.compensationTerms));
    if (savedVehicle && url.pathname === "/api/v1/rides/driver-profile")
      return Response.json({ profile: savedVehicle, driverStatus: true });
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
    readonly savedVehicle?: unknown;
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
  globalThis.fetch = transportRoutes(
    options.writes ?? [],
    options.stored ?? null,
    options.savedVehicle ?? null,
  ) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    rtl = await import("@testing-library/react");
    await (await import("@hooma/ui/i18n")).prepareInterfaceOverlay("play", "en");
    const { RoutedFrontendProvider } = await import("./helpers/routed-frontend.ts");
    const { RideOfferCreatePage } =
      await import("../packages/frontend/src/rides/RideOfferCreatePage.tsx");
    const rendered = rtl.render(
      React.createElement(
        RoutedFrontendProvider,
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

test("a plain Offer entry is an ordinary GENERAL offer with no Matchday/Anywhere choice", async () => {
  await withOfferCreatePage("", async (view) => {
    assert.ok(
      view.getByRole("button", { name: "Back", hidden: true }),
      "the step screen has its own way out",
    );
    assert.equal(view.queryByRole("radiogroup", { name: "Ride type" }), null);
    assert.equal(view.queryByText("TRIP"), null, "the ordinary offer has no generic TRIP heading");
    assert.ok(view.getByLabelText("Where are you leaving from?"));
  });
});

test("a retired On My Way link opens the ordinary Share a Seat form with every price choice", async () => {
  await withOfferCreatePage("?context=GENERAL&shortcut=on-my-way", async (view) => {
    assert.equal(view.queryByText("On My Way"), null);
    assert.ok(view.getByRole("heading", { name: "Share a Seat", hidden: true }));
    const origin = view.getByLabelText("Where are you leaving from?");
    const destination = view.getByLabelText("Where are you going?");
    assert.ok(origin.compareDocumentPosition(destination) & 4, "origin precedes destination");
    for (const name of ["Free", "Split Gas", "Cash Offer"])
      view.getByRole("button", { name, hidden: true });
  });
});

async function fillOfferRoute(view: ReturnType<Rtl["render"]>) {
  rtl.fireEvent.change(view.getByLabelText("Where are you leaving from?"), {
    target: { value: "Lac 2" },
  });
  rtl.fireEvent.change(view.getByLabelText("Where are you going?"), {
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

test("Share a Seat offers Free, Split Gas and Cash Offer", async () => {
  await withOfferCreatePage("", async (view) => {
    for (const name of ["Free", "Split Gas", "Cash Offer"])
      view.getByRole("button", { name, hidden: true });
    assert.equal(view.queryByRole("button", { name: "Free ride", hidden: true }), null);
  });
});

test("a per-seat quote is never reinterpreted as a total: Split Gas clears it, reports the missing total, and submits the entered total while still selected", async () => {
  const writes: OfferWrite[] = [];
  await withOfferCreatePage(
    "?context=GENERAL",
    async (view) => {
      await fillOfferRoute(view);
      rtl.fireEvent.click(view.getByRole("button", { name: "Cash Offer", hidden: true }));
      rtl.fireEvent.change(view.getByLabelText("Currency"), { target: { value: "USD" } });
      rtl.fireEvent.change(view.getByLabelText("Amount"), { target: { value: "20" } });
      assert.equal((view.getByLabelText("Charge") as HTMLSelectElement).value, "PER_SEAT");

      rtl.fireEvent.click(view.getByRole("button", { name: "Split Gas", hidden: true }));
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
      rtl.fireEvent.click(view.getByRole("button", { name: "Split Gas", hidden: true }));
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
      rtl.fireEvent.click(view.getByRole("button", { name: "Cash Offer", hidden: true }));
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
      rtl.fireEvent.click(view.getByRole("button", { name: "Split Gas", hidden: true }));
      rtl.fireEvent.change(view.getByLabelText("Amount"), { target: { value: "50" } });
      rtl.fireEvent.click(view.getByRole("button", { name: "Free", hidden: true }));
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
          view
            .getByRole("button", { name: "Charge cash", hidden: true })
            .getAttribute("aria-pressed"),
          "true",
        );
        assert.equal(view.queryByRole("button", { name: "Split Gas", hidden: true }), null);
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
        view.getByRole("button", { name: "Split Gas", hidden: true });
        await fillOfferRoute(view);
        await publishOffer(view, writes);
        const createAnother = await view.findByRole("link", { name: "Create another" });
        assert.doesNotMatch(createAnother.getAttribute("href") ?? "", /shortcut=/);
      },
      { writes },
    );
  }
});

test("retrying a publish whose answer was lost sends the same attempt, so the ride is posted once", async () => {
  const writes: OfferWrite[] = [];
  await withOfferCreatePage(
    "?context=GENERAL",
    async (view) => {
      const answer = globalThis.fetch;
      globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
        const response = await answer(input, init);
        if (init?.method === "POST" && writes.length === 1) throw new TypeError("Failed to fetch");
        return response;
      }) as typeof fetch;
      await fillOfferRoute(view);
      const form = view.container.querySelector("form") as HTMLFormElement;
      rtl.fireEvent.submit(form);
      await rtl.waitFor(() => assert.notEqual(errorText(view), ""));
      rtl.fireEvent.submit(form);
      await rtl.waitFor(() => assert.equal(writes.length, 2));
      const keys = writes.map((write) => write.body?.idempotencyKey);
      assert.match(String(keys[0]), /^[0-9a-f-]{36}$/);
      assert.equal(keys[1], keys[0]);
    },
    { writes },
  );
});

test("copying the saved vehicle photo is offered only when a photo is saved", async () => {
  for (const photoMediaId of [null, "photo-1"]) {
    const savedVehicle = {
      make: "Kia",
      model: "Rio",
      year: null,
      color: null,
      photoMediaId,
      photoUrl: photoMediaId ? "/api/v1/rides/driver-profile/photo" : null,
      createdAt: future,
      updatedAt: future,
    };
    await withOfferCreatePage(
      "",
      async (view) => {
        await rtl.waitFor(() =>
          assert.equal((view.getByLabelText("Vehicle make") as HTMLInputElement).value, "Kia"),
        );
        const copy = view.queryByRole("checkbox", {
          name: "Copy the saved vehicle photo into this offer",
          hidden: true,
        }) as HTMLInputElement | null;
        assert.equal(copy !== null, photoMediaId !== null);
        if (copy) assert.equal(copy.checked, true);
      },
      { savedVehicle },
    );
  }
});
