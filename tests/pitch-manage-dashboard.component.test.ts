import assert from "node:assert/strict";
import test from "node:test";
import type * as TestingLibrary from "@testing-library/react";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.ts";

const place = (overrides: Record<string, unknown> = {}) => ({
  id: "place-1",
  slug: "p",
  name: "FS Stadium",
  address: "1 Rue",
  city: "La Goulette",
  houma: null,
  countryCode: "TN",
  timezone: "Africa/Tunis",
  latitude: null,
  longitude: null,
  phone: null,
  websiteUrl: null,
  imageUrl: null,
  images: [],
  description: null,
  category: null,
  email: null,
  menuItems: [],
  submissionOrigin: null,
  moderationStatus: "APPROVED",
  archivedAt: null,
  mediaImageLimit: 3,
  ...overrides,
});
const field = (id: string, archivedAt: string | null = null) => ({
  id,
  placeId: "place-1",
  name: id,
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  baseRateMinor: 40_000,
  currency: "TND",
  archivedAt,
});
const waiting = (id: string) => ({
  id,
  status: "ACTIVE",
  confirmedAt: null,
  startsAt: "2030-06-20T10:00:00.000Z",
  endsAt: "2030-06-20T11:00:00.000Z",
  durationMinutes: 60,
  quotedPriceMinor: 12_000,
  quotedCurrency: "TND",
  paymentMethod: "CASH",
  paymentStatus: "UNPAID",
  createdAt: "2030-06-01T00:00:00.000Z",
  resource: { id: "f1", name: "f1", format: "FIVE_V_FIVE", surfaceType: "ARTIFICIAL_TURF" },
  place: { ...place(), timeZone: "Africa/Tunis" },
  viewerRole: "OWNER",
  customer: { username: "sam", displayName: "Sam Player", photoUrl: null },
  callbackPhone: "+21612345678",
  allowedActions: ["CONFIRM_BOOKING", "CANCEL_BOOKING"],
});

async function withDashboard(
  options: {
    verifiedOwnership?: boolean;
    approved?: boolean;
    place?: Record<string, unknown>;
    bookings?: unknown[];
    bookingPages?: (cursor: string | null) => {
      status?: number;
      items: unknown[];
      next: string | null;
    };
    fields?: unknown[];
    search?: string;
  },
  run: (ctx: {
    testing: typeof TestingLibrary;
    view: ReturnType<typeof TestingLibrary.render>;
  }) => Promise<void>,
) {
  const env = installPitchDom(
    `http://localhost/pitch/manage?placeId=place-1${options.search ?? ""}`,
  );
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    if (path.endsWith("/pitch/place-1/manage"))
      return jsonResponse({
        place: place(options.place),
        verifiedOwnership: options.verifiedOwnership ?? true,
        pendingApplication: null,
        latestRejectedApplication: null,
        approvedPitch:
          (options.approved ?? true)
            ? { id: "cap", summary: "d", hourlyRateMinor: 1, currency: "TND", approvedAt: null }
            : null,
      });
    if (path.endsWith("/pitch/place-1/resources"))
      return jsonResponse(
        options.fields ?? [field("f1"), field("f2"), field("f3", "2030-01-01T00:00:00.000Z")],
      );
    if (path.endsWith("/bookings")) {
      if (options.bookingPages) {
        const page = options.bookingPages(new URL(String(input)).searchParams.get("cursor"));
        return page.status
          ? jsonResponse({ error: { code: "BOOM", message: "boom" } }, page.status)
          : jsonResponse({ items: page.items, nextCursor: page.next });
      }
      return jsonResponse({ items: options.bookings ?? [], nextCursor: null });
    }
    if (path.endsWith("/schedule")) return jsonResponse([]);
    return jsonResponse({ error: { code: "NOT_MOCKED", message: path } }, 404);
  }) as typeof fetch;
  const React = await env.installReact();
  const testing = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchManagePage } = await import("../packages/frontend/src/pitch/PitchManagePage.tsx");
  const { BrowserRouter } = await import("react-router-dom");
  try {
    const view = testing.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(BrowserRouter, null, React.createElement(PitchManagePage)),
      ),
    );
    await run({ testing, view });
  } finally {
    testing.cleanup();
    env.restore();
  }
}

test("the dashboard shows the venue overview, six management tiles and three venue rows, with no long forms", async () => {
  await withDashboard({}, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("2 rentable fields")));
    assert.ok(view.getByText("Currently public"));
    assert.ok(view.getByRole("heading", { name: "FS Stadium" }));
    assert.ok(view.getByText("La Goulette"));
    assert.equal(
      view.getByRole("link", { name: /View Pitch/ }).getAttribute("href"),
      "/pitch/place-1",
    );
    const tiles = [...view.container.querySelectorAll(".pitch-manage-tile")].map(
      (node) => node.querySelector("strong")?.textContent,
    );
    assert.deepEqual(tiles, [
      "Calendar",
      "Reservations",
      "Rentable fields",
      "Pricing",
      "Opening hours",
      "Setup checklist",
    ]);
    assert.ok(view.getByText("Venue information"));
    for (const title of ["Pitch gallery", "Location", "Public information"]) {
      assert.ok(view.getByText(title));
    }
    // The old long page's editors are not on the dashboard.
    assert.equal(view.queryByLabelText("Field name"), null);
    assert.equal(view.queryByRole("button", { name: "Save map location" }), null);
    assert.equal(view.queryByText("Advanced: venue time zone"), null);
    // No photograph: the approved fallback is shown, never a broken image.
    assert.ok(view.getByText("Pitch photo unavailable"));
  });
});

test("Needs action reports the shared queue count and opens the existing reservations list", async () => {
  await withDashboard({ bookings: [waiting("b1"), waiting("b2")] }, async ({ testing, view }) => {
    await testing.waitFor(() =>
      assert.ok(view.getAllByText("2 awaiting confirmation").length >= 1),
    );
    testing.fireEvent.click(view.getByRole("button", { name: /Needs action/ }));
    await testing.waitFor(() =>
      assert.ok(view.getAllByRole("button", { name: /Confirm/ }).length >= 2),
    );
    assert.ok(view.getAllByText(/Call each customer/).length === 1);
    // The return path leads back to the dashboard.
    testing.fireEvent.click(view.getByRole("link", { name: /Manage Pitch/ }));
    await testing.waitFor(() => assert.ok(view.getByText("Venue information")));
  });
  await withDashboard({}, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("Nothing is waiting for confirmation")));
  });
});

test("every dashboard entry opens its existing management component and returns to the dashboard", async () => {
  const entries: ReadonlyArray<readonly [RegExp, RegExp | string]> = [
    [/^Calendar/, "Calendar field"],
    [/^Reservations/, /Needs action/],
    [/^Rentable fields/, "Field name"],
    [/^Pricing/, /Manage rates/],
    [/^Opening hours/, /Manage hours/],
    [/^Setup checklist/, /Setup checklist/],
    [/^Pitch gallery/, /Add image URL/],
    [/^Location/, "Save map location"],
  ];
  await withDashboard({}, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("2 rentable fields")));
    for (const [entry, expected] of entries) {
      testing.fireEvent.click(view.getAllByRole("button", { name: entry })[0]!);
      await testing.waitFor(() => assert.equal(view.queryByText("Venue information"), null));
      await testing.waitFor(() =>
        typeof expected === "string"
          ? assert.ok(
              view.queryByLabelText(expected) ?? view.queryByRole("button", { name: expected }),
            )
          : assert.ok(
              view.queryAllByText(expected).length ||
                view.queryAllByRole("button", { name: expected }).length,
            ),
      );
      testing.fireEvent.click(view.getByRole("link", { name: /Manage Pitch/ }));
      await testing.waitFor(() => assert.ok(view.getByText("Venue information")));
    }
    // Public information is the existing authorized listing editor.
    assert.equal(
      view.getByRole("link", { name: /Public information/ }).getAttribute("href"),
      "/pitch/edit?placeId=place-1",
    );
  });
});

test("an App Admin sees the read-only dashboard without owner operations", async () => {
  await withDashboard({ verifiedOwnership: false }, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("2 rentable fields")));
    assert.equal(view.queryByRole("button", { name: /Needs action/ }), null);
    for (const hidden of [/^Calendar/, /^Reservations/, /^Location/]) {
      assert.equal(view.queryByRole("button", { name: hidden }), null);
    }
    assert.equal(view.queryByRole("link", { name: /Public information/ }), null);
    assert.ok(view.getByText(/view-only/));
    assert.ok(view.getByRole("button", { name: /^Pricing/ }));
  });
});

test("a section that is not permitted for the viewer cannot be opened by URL", async () => {
  await withDashboard(
    { verifiedOwnership: false, search: "&section=calendar" },
    async ({ testing, view }) => {
      await testing.waitFor(() => assert.ok(view.getByText("Venue information")));
      assert.equal(view.queryByLabelText("Calendar field"), null);
    },
  );
});

test("a venue without an approved Pitch keeps onboarding and photo management reachable", async () => {
  await withDashboard({ approved: false }, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("Not public")));
    assert.equal(view.queryByRole("button", { name: /^Calendar/ }), null);
    assert.ok(view.getByRole("button", { name: /^Pitch gallery/ }));
  });
});

test("Needs action follows every reservation page and never presents a partial page as complete", async () => {
  await withDashboard(
    {
      bookingPages: (cursor) =>
        cursor === null
          ? { items: [waiting("b1")], next: "c1" }
          : { items: [waiting("b2")], next: null },
    },
    async ({ testing, view }) => {
      await testing.waitFor(() =>
        assert.ok(view.getAllByText("2 awaiting confirmation").length >= 1),
      );
    },
  );
  // Endless history: the bounded read reports a lower bound, not a total.
  await withDashboard(
    {
      bookingPages: (cursor) => {
        const n = Number(cursor ?? 0);
        return { items: [waiting(`b${n}`)], next: String(n + 1) };
      },
    },
    async ({ testing, view }) => {
      await testing.waitFor(() =>
        assert.ok(view.getAllByText("10+ awaiting confirmation").length >= 1),
      );
    },
  );
  // A later page failing is an error, not a smaller count.
  await withDashboard(
    {
      bookingPages: (cursor) =>
        cursor === null
          ? { items: [waiting("b1")], next: "c1" }
          : { status: 500, items: [], next: null },
    },
    async ({ testing, view }) => {
      await testing.waitFor(() => assert.ok(view.getByText(/Unable to load|boom/i)));
      assert.equal(view.queryByText("1 awaiting confirmation"), null);
    },
  );
});

test("the booking queue clears its error on a later read and never shows another venue's data", async () => {
  const env = installPitchDom();
  const React = await env.installReact();
  const testing = await import("@testing-library/react");
  const { usePitchBookingQueue } =
    await import("../packages/frontend/src/pitch/usePitchBookingQueue.ts");
  try {
    let fail = true;
    const api = {
      listPlaceBookings: async (placeId: string) => {
        if (fail) throw new Error("down");
        return { items: [{ ...waiting(`b-${placeId}`) }], nextCursor: null };
      },
    } as never;
    const hook = testing.renderHook(
      (props: { placeId: string; epoch: number }) =>
        usePitchBookingQueue(
          api,
          props.placeId,
          true,
          props.epoch,
          (_reason, fallback) => fallback,
        ),
      { initialProps: { placeId: "place-1", epoch: 0 } },
    );
    await testing.waitFor(() =>
      assert.equal(hook.result.current.error, "Unable to load Pitch bookings"),
    );
    fail = false;
    hook.rerender({ placeId: "place-1", epoch: 1 });
    await testing.waitFor(() => assert.equal(hook.result.current.pending.length, 1));
    assert.equal(hook.result.current.error, "");
    assert.equal(hook.result.current.complete, true);
    // Venue change: nothing from place-1 is exposed while place-2 is unread.
    fail = true;
    hook.rerender({ placeId: "place-2", epoch: 1 });
    assert.equal(hook.result.current.loaded, false);
    assert.equal(hook.result.current.pending.length, 0);
    await testing.waitFor(() =>
      assert.equal(hook.result.current.error, "Unable to load Pitch bookings"),
    );
    assert.equal(hook.result.current.loaded, false);
    void React;
  } finally {
    testing.cleanup();
    env.restore();
  }
});

test("opening and leaving a section keeps one dashboard entry in history", async () => {
  await withDashboard({}, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("2 rentable fields")));
    const idx = () => (window.history.state as { idx?: number } | null)?.idx;
    assert.equal(idx(), 0);
    testing.fireEvent.click(view.getAllByRole("button", { name: /^Pricing/ })[0]!);
    await testing.waitFor(() =>
      assert.equal(window.location.search.includes("section=pricing"), true),
    );
    assert.equal(idx(), 1);
    // Switching section replaces the entry; it does not stack another.
    testing.fireEvent.click(view.getByRole("link", { name: /Manage Pitch/ }));
    await testing.waitFor(() => assert.ok(view.getByText("Venue information")));
    assert.equal(idx(), 0);
    assert.equal(window.location.search.includes("section"), false);
  });
  // A deep link has no dashboard entry behind it: returning replaces, never pushes.
  await withDashboard({ search: "&section=hours" }, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getAllByText(/Manage hours/).length));
    const before = window.history.length;
    testing.fireEvent.click(view.getByRole("link", { name: /Manage Pitch/ }));
    await testing.waitFor(() => assert.ok(view.getByText("Venue information")));
    assert.equal(window.history.length, before);
  });
});

test("an incomplete read shows no completion check and a deep-linked section stays unmarked after switching", async () => {
  await withDashboard(
    { bookingPages: (cursor) => ({ items: [], next: String(Number(cursor ?? 0) + 1) }) },
    async ({ testing, view }) => {
      await testing.waitFor(() =>
        assert.ok(view.getByText("None waiting in the latest 500 reservations")),
      );
      assert.equal(view.container.querySelector(".pitch-manage-needs__done"), null);
    },
  );
  await withDashboard({}, async ({ testing, view }) => {
    await testing.waitFor(() =>
      assert.ok(view.container.querySelector(".pitch-manage-needs__done")),
    );
  });
  await withDashboard({ search: "&section=setup" }, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getAllByText(/Setup checklist/).length));
    const row = () => view.container.querySelector<HTMLElement>('a[href$="section=pricing"]');
    await testing.waitFor(() => assert.ok(row()));
    testing.fireEvent.click(row()!);
    await testing.waitFor(() =>
      assert.equal(window.location.search.includes("section=pricing"), true),
    );
    assert.equal(
      (window.history.state as { usr?: { pitchManageFromDashboard?: boolean } }).usr
        ?.pitchManageFromDashboard,
      false,
    );
    const before = window.history.length;
    testing.fireEvent.click(view.getByRole("link", { name: /Manage Pitch/ }));
    await testing.waitFor(() => assert.ok(view.getByText("Venue information")));
    assert.equal(window.history.length, before);
  });
});
