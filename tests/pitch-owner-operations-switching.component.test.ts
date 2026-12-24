import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.ts";

const field = (placeId: string, id: string, name: string) => ({
  id,
  placeId,
  name,
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  baseRateMinor: 40_000,
  currency: "TND",
  archivedAt: null,
});
const bookingSlot = (date: string) => ({
  status: "RESERVED",
  awaitingConfirmation: false,
  bookingId: "booking-1",
  startsAt: `${date}T12:00:00.000Z`,
  endsAt: `${date}T13:00:00.000Z`,
  amountMinor: 40_000,
  currency: "TND",
  paymentStatus: "UNPAID",
});

test("venue switching never reads a calendar with another venue's field; overlapping field reads settle on the latest; a refresh re-reads the open booking", async (t) => {
  const env = installPitchDom();
  const { pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-15T10:00:00Z") });
  const today = pitchCalendarToday("Africa/Tunis");
  const calls: string[] = [];
  const venueB: { release: ((response: Response) => void) | null } = { release: null };
  const listResolvers: Array<(response: Response) => void> = [];
  let holdListsFor: string | null = null;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const path = url.pathname;
    calls.push(path);
    const list = /pitch\/([^/]+)\/resources$/.exec(path);
    if (list) {
      const place = list[1]!;
      if (place === holdListsFor)
        return new Promise<Response>((resolve) => listResolvers.push(resolve));
      if (place === "place-b" && !venueB.release)
        return new Promise<Response>((resolve) => (venueB.release = resolve));
      return jsonResponse([
        field(place, `${place}-field`, `${place} field`),
        field(place, `${place}-second`, `${place} second`),
      ]);
    }
    const dayMatch = /places\/([^/]+)\/resources\/([^/]+)\/calendar\/day$/.exec(path);
    if (dayMatch)
      return jsonResponse({
        resourceId: dayMatch[2],
        resourceName: "n",
        date: url.searchParams.get("date"),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        setupMissing: [],
        slots: [bookingSlot(today)],
      });
    if (/calendar\/month$/.test(path))
      return jsonResponse({
        resourceId: "x",
        resourceName: "n",
        month: today.slice(0, 7),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        setupMissing: [],
        days: [],
      });
    if (path.endsWith("/bookings/booking-1"))
      return jsonResponse({
        id: "booking-1",
        status: "ACTIVE",
        startsAt: `${today}T12:00:00.000Z`,
        endsAt: `${today}T13:00:00.000Z`,
        durationMinutes: 60,
        quotedPriceMinor: 40_000,
        quotedCurrency: "TND",
        paymentMethod: "CASH",
        paymentStatus: "UNPAID",
        createdAt: "2030-01-01T00:00:00.000Z",
        resource: {
          id: "a-field",
          name: "n",
          format: "FIVE_V_FIVE",
          surfaceType: "ARTIFICIAL_TURF",
          environment: "OUTDOOR",
        },
        place: {
          id: "place-a",
          slug: "a",
          name: "A",
          address: "x",
          city: "t",
          timeZone: "Africa/Tunis",
        },
        viewerRole: "OWNER",
        customer: { username: "s", displayName: "Sam", photoUrl: null },
        allowedActions: ["MARK_PAID"],
      });
    return jsonResponse({ error: { code: "NOT_MOCKED", message: path } }, 404);
  }) as typeof fetch;
  const React = await env.installReact();
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider, useHoomaFrontend } =
    await import("../packages/frontend/src/context.tsx");
  const { createPitchApi } = await import("../packages/frontend/src/pitch/api.ts");
  const { usePitchOwnerOperations } =
    await import("../packages/frontend/src/pitch/usePitchOwnerOperations.ts");
  const { PitchOwnerCalendar } =
    await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
  function Host({ placeId }: { placeId: string }) {
    const { transport, protectedError } = useHoomaFrontend();
    const api = React.useMemo(() => createPitchApi(transport), [transport]);
    const operations = usePitchOwnerOperations(api, placeId, true, protectedError);
    return React.createElement(
      React.Fragment,
      null,
      React.createElement(
        "button",
        { type: "button", onClick: operations.blocksChanged },
        "advance calendar",
      ),
      React.createElement(
        "button",
        { type: "button", onClick: () => void operations.fieldsChanged() },
        "fields changed",
      ),
      React.createElement(
        "output",
        { "aria-label": "fields" },
        operations.resources?.map((item) => item.name).join(",") ?? "none",
      ),
      React.createElement(PitchOwnerCalendar, {
        placeId,
        venueTimeZone: "Africa/Tunis",
        resources: operations.resources,
        resourcesError: operations.resourcesError,
        refreshEpoch: operations.calendarEpoch,
        onBlocksChanged: operations.blocksChanged,
        onPaymentConfirmed: operations.paymentConfirmed,
      }),
    );
  }
  const wrap = (placeId: string) =>
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(Host, { placeId }),
    );
  try {
    const view = render(wrap("place-a"));
    await waitFor(() =>
      assert.ok(
        calls.some((call) => call.endsWith("place-a/resources/place-a-field/calendar/day")),
      ),
    );

    // The owner has explicitly chosen venue A's field, so a remembered choice exists.
    fireEvent.change(view.getByLabelText("Calendar field"), {
      target: { value: "place-a-second" },
    });
    // Venue switch: venue B's list is slow; nothing may be read for place B with venue A's field.
    calls.length = 0;
    view.rerender(wrap("place-b"));
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.deepEqual(
      calls.filter((call) => call.includes("/calendar")),
      [],
      "no calendar read while the new venue's field list is loading",
    );
    venueB.release?.(jsonResponse([field("place-b", "place-b-field", "place-b field")]));
    await waitFor(() =>
      assert.ok(
        calls.some((call) => call.endsWith("place-b/resources/place-b-field/calendar/day")),
      ),
    );
    assert.ok(
      !calls.some((call) => call.includes("place-b/resources/place-a-second")),
      "venue A's field identity is never used for venue B",
    );

    // Overlapping same-venue field reads: the earlier read resolves LAST and must not win.
    view.rerender(wrap("place-a"));
    await waitFor(() =>
      assert.ok(view.getByLabelText("fields").textContent?.includes("place-a field")),
    );
    holdListsFor = "place-a";
    const before = listResolvers.length;
    fireEvent.click(view.getByRole("button", { name: "advance calendar" })); // not a field read
    assert.equal(listResolvers.length, before);
    view.rerender(wrap("place-b")); // venue switch away and back issues two overlapping place-a reads
    view.rerender(wrap("place-a"));
    view.rerender(wrap("place-b"));
    view.rerender(wrap("place-a"));
    await waitFor(() => assert.ok(listResolvers.length >= 2));
    const [older, newer] = [listResolvers[0]!, listResolvers[listResolvers.length - 1]!];
    newer(jsonResponse([field("place-a", "place-a-field", "latest list")]));
    await waitFor(() => assert.equal(view.getByLabelText("fields").textContent, "latest list"));
    older(jsonResponse([field("place-a", "place-a-field", "older list")]));
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(
      view.getByLabelText("fields").textContent,
      "latest list",
      "the older overlapping read never overwrites the latest",
    );

    // Booking detail refresh: an open reservation is re-read when the calendar refreshes.
    holdListsFor = null;
    view.rerender(wrap("place-a"));
    await waitFor(() =>
      assert.ok(view.getAllByRole("button", { name: /Confirmed · unpaid/ }).length >= 1),
    );
    fireEvent.click(view.getAllByRole("button", { name: /Confirmed · unpaid/ })[0]!);
    await waitFor(() => assert.ok(view.getByText(/Sam/)));
    const bookingReads = () => calls.filter((call) => call.endsWith("/bookings/booking-1")).length;
    const readsBefore = bookingReads();
    fireEvent.click(view.getByRole("button", { name: "advance calendar" }));
    await waitFor(() => assert.equal(bookingReads(), readsBefore + 1));

    // A field change reads the field list once and the open day once, against the settled list.
    await new Promise((resolve) => setTimeout(resolve, 60));
    const countOf = (suffix: string) => calls.filter((call) => call.endsWith(suffix)).length;
    const listsBefore = countOf("place-a/resources");
    const daysBefore = countOf("/calendar/day");
    fireEvent.click(view.getByRole("button", { name: "fields changed" }));
    await waitFor(() => assert.equal(countOf("place-a/resources"), listsBefore + 1));
    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(
      countOf("/calendar/day"),
      daysBefore + 1,
      "one calendar read after a field change",
    );
  } finally {
    cleanup();
    env.restore();
  }
});
