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

const listReads: string[] = [];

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
  listReads.length = 0;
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
    if (path.endsWith("/bookings/awaiting-count")) {
      listReads.push("count");
      return options.countFails
        ? jsonResponse({ error: { code: "BOOM", message: "boom" } }, 500)
        : jsonResponse({
            awaitingCount:
              options.awaitingCount ??
              (options.bookings ?? []).filter(
                (b) => (b as { confirmedAt: unknown }).confirmedAt === null,
              ).length,
          });
    }
    if (path.endsWith("/bookings")) {
      const url = new URL(String(input));
      const view = url.searchParams.get("view");
      listReads.push(`list:${view}`);
      const all = (options.bookings ?? []) as { id: string; confirmedAt: unknown }[];
      const mine = all.filter((b) => (view === "awaiting") === (b.confirmedAt === null));
      const limit = Number(url.searchParams.get("limit") ?? 20);
      const cursor = url.searchParams.get("cursor");
      const start = cursor ? mine.findIndex((b) => b.id === cursor) + 1 : 0;
      const items = mine.slice(start, start + limit);
      return jsonResponse({
        items,
        nextCursor: start + limit < mine.length ? items.at(-1)!.id : null,
      });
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
    testing.fireEvent.click(view.getByRole("button", { name: "Close" }));
    await testing.waitFor(() => assert.ok(view.queryByRole("dialog") === null));
  });
  await withDashboard({}, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("Nothing is waiting for confirmation")));
  });
});

test("every dashboard entry opens its existing management component and returns to the dashboard", async () => {
  const entries: ReadonlyArray<readonly [RegExp, RegExp | string]> = [
    [/^Calendar/, "Calendar field"],
    [/^Reservations/, /Needs action/],
    [/^Rentable fields/, "Add a rentable field"],
    [/^Pricing/, "Field name"],
    [/^Opening hours/, /opening hours/i],
    [/^Setup checklist/, /Setup checklist/],
    [/^Pitch gallery/, /Add image URL/],
    [/^Location/, "Save map location"],
  ];
  await withDashboard({}, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText("2 rentable fields")));
    for (const [entry, expected] of entries) {
      testing.fireEvent.click(view.getAllByRole("button", { name: entry })[0]!);
      await testing.waitFor(() => assert.ok(view.getByRole("dialog")));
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
      testing.fireEvent.click(view.getByRole("button", { name: "Close" }));
      await testing.waitFor(() => assert.ok(view.queryByRole("dialog") === null));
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

test("the dashboard shows the exact awaiting count without loading reservation history", async () => {
  await withDashboard({ awaitingCount: 75 }, async ({ testing, view }) => {
    await testing.waitFor(() =>
      assert.ok(view.getAllByText("75 awaiting confirmation").length >= 1),
    );
    assert.deepEqual(listReads, ["count"]);
  });
  // A failed read is an error, never a zero or a completion check.
  await withDashboard({ countFails: true }, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByText(/Unable to load|boom/i)));
    assert.equal(view.container.querySelector(".pitch-manage-needs__done"), null);
  });
});

test("the Reservations section pages the awaiting queue and the other reservations", async () => {
  const many = Array.from({ length: 25 }, (_, i) => waiting(`w${String(i).padStart(2, "0")}`));
  const done = { ...waiting("c1"), confirmedAt: "2030-06-02T00:00:00.000Z" };
  await withDashboard({ bookings: [...many, done] }, async ({ testing, view }) => {
    await testing.waitFor(() =>
      assert.ok(view.getAllByText("25 awaiting confirmation").length >= 1),
    );
    testing.fireEvent.click(view.getByRole("button", { name: /Needs action/ }));
    await testing.waitFor(() =>
      assert.equal(
        view.container.querySelectorAll('section[aria-label="Reservations"] .pitch-row').length,
        21,
      ),
    );
    testing.fireEvent.click(view.getAllByRole("button", { name: "Show more" })[0]!);
    await testing.waitFor(() =>
      assert.equal(
        view.container.querySelectorAll('section[aria-label="Reservations"] .pitch-row').length,
        26,
      ),
    );
    assert.ok(view.getByText("All reservations"));
  });
});

test("the awaiting count clears its error on a later read and never shows another venue's count", async () => {
  const env = installPitchDom();
  await env.installReact();
  const testing = await import("@testing-library/react");
  const { usePitchAwaitingCount } =
    await import("../packages/frontend/src/pitch/usePitchAwaitingCount.ts");
  try {
    let fail = true;
    const api = {
      countAwaitingBookings: async (placeId: string) => {
        if (fail) throw new Error("down");
        return { awaitingCount: placeId === "place-1" ? 3 : 7 };
      },
    } as never;
    const hook = testing.renderHook(
      (props: { placeId: string; epoch: number }) =>
        usePitchAwaitingCount(api, props.placeId, true, props.epoch, (_r, fallback) => fallback),
      { initialProps: { placeId: "place-1", epoch: 0 } },
    );
    await testing.waitFor(() =>
      assert.equal(hook.result.current.error, "Unable to load Pitch bookings"),
    );
    fail = false;
    hook.rerender({ placeId: "place-1", epoch: 1 });
    await testing.waitFor(() => assert.equal(hook.result.current.count, 3));
    assert.equal(hook.result.current.error, "");
    fail = true;
    hook.rerender({ placeId: "place-2", epoch: 1 });
    assert.equal(hook.result.current.loaded, false);
    assert.equal(hook.result.current.count, 0);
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
    testing.fireEvent.click(view.getByRole("button", { name: "Close" }));
    await testing.waitFor(() => assert.ok(view.queryByRole("dialog") === null));
    assert.equal(idx(), 0);
    assert.equal(window.location.search.includes("section"), false);
  });
  // A deep link has no dashboard entry behind it: returning replaces, never pushes.
  await withDashboard({ search: "&section=hours" }, async ({ testing, view }) => {
    await testing.waitFor(() => assert.ok(view.getByRole("dialog", { name: "Opening hours" })));
    const before = window.history.length;
    testing.fireEvent.click(view.getByRole("button", { name: "Close" }));
    await testing.waitFor(() => assert.ok(view.queryByRole("dialog") === null));
    assert.equal(window.history.length, before);
  });
});

test("the completion check shows for a clean zero and a deep-linked section stays unmarked after switching", async () => {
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
    testing.fireEvent.click(view.getByRole("button", { name: "Close" }));
    await testing.waitFor(() => assert.ok(view.queryByRole("dialog") === null));
    assert.equal(window.history.length, before);
  });
});
