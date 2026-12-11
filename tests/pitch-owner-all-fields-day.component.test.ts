import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.ts";

const place = {
  id: "place-1",
  slug: "p",
  name: "Demo Pitch",
  address: "1 Rue",
  city: "Tunis",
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
};
const field = (id: string, name: string, archivedAt: string | null = null) => ({
  id,
  placeId: "place-1",
  name,
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  baseRateMinor: 40_000,
  currency: "TND",
  archivedAt,
});
const day = (id: string, name: string, date: string, slots: unknown[]) => ({
  resourceId: id,
  resourceName: name,
  date,
  timeZone: "Africa/Tunis",
  bookable: true,
  unavailableReason: null,
  setupMissing: [],
  slots,
});
const available = (hour: number, date: string) => ({
  status: "AVAILABLE",
  startsAt: `${date}T${String(hour).padStart(2, "0")}:00:00.000Z`,
  endsAt: `${date}T${String(hour + 1).padStart(2, "0")}:00:00.000Z`,
  hourlyRateMinor: 40_000,
  slotPriceMinor: 40_000,
  currency: "TND",
});

test("All fields reads only the selected date, at most three fields at once, and reports failures honestly", async (t) => {
  const env = installPitchDom("http://localhost/pitch/manage?placeId=place-1&section=calendar");
  const { pitchCalendarToday, shiftPitchCalendarDate } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-15T10:00:00Z") });
  const today = pitchCalendarToday("Africa/Tunis");
  const tomorrow = shiftPitchCalendarDate(today, 1);
  const fields = [
    field("f1", "Alpha"),
    field("f2", "Bravo"),
    field("f3", "Charlie"),
    field("f4", "Delta"),
    field("f5", "Echo archived", "2030-01-01T00:00:00.000Z"),
  ];
  const dayCalls: string[] = [];
  const monthCalls: string[] = [];
  let inflight = 0;
  let maxInflight = 0;
  const pending = new Map<string, (response: Response) => void>();
  let holdFirstDate = false;
  let bravoFails = true;
  let heldSignal: AbortSignal | null | undefined;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    const path = url.pathname;
    if (path.endsWith("/manage"))
      return jsonResponse({
        place,
        verifiedOwnership: true,
        pendingApplication: null,
        latestRejectedApplication: null,
        approvedPitch: {
          id: "cap",
          summary: "d",
          hourlyRateMinor: 1,
          currency: "TND",
          approvedAt: null,
        },
      });
    if (path.endsWith("/place-1/resources")) return jsonResponse(fields);
    if (path.endsWith("/schedule")) return jsonResponse([]);
    if (path.endsWith("/bookings")) return jsonResponse({ items: [], nextCursor: null });
    const dayMatch = /resources\/(f\d)\/calendar\/day$/.exec(path);
    if (dayMatch) {
      const id = dayMatch[1]!;
      const date = url.searchParams.get("date")!;
      dayCalls.push(`${id}@${date}`);
      const name = fields.find((item) => item.id === id)!.name;
      const body = day(id, name, date, [
        available(10, date),
        date === today
          ? {
              status: "RESERVED",
              awaitingConfirmation: false,
              bookingId: `b-${id}`,
              startsAt: `${date}T12:00:00.000Z`,
              endsAt: `${date}T13:00:00.000Z`,
              amountMinor: 40_000,
              currency: "TND",
              paymentStatus: "UNPAID",
            }
          : {
              status: "BLOCKED",
              blockId: `k-${id}`,
              startsAt: `${date}T14:00:00.000Z`,
              endsAt: `${date}T15:00:00.000Z`,
              reason: "PHONE_RESERVATION",
            },
      ]);
      if (holdFirstDate && date !== today && id === "f1") {
        heldSignal = init?.signal;
        // Held on purpose; this superseded old-date read is not part of the new date's cap.
        return new Promise<Response>((resolve) => pending.set(id, resolve));
      }
      inflight += 1;
      maxInflight = Math.max(maxInflight, inflight);
      await new Promise((resolve) => setTimeout(resolve, 20));
      inflight -= 1;
      if (id === "f2" && bravoFails)
        return jsonResponse({ error: { code: "SERVER_ERROR", message: "boom" } }, 500);
      return jsonResponse(body);
    }
    if (path.endsWith("/calendar/month") || /calendar$/.test(path)) {
      monthCalls.push(path);
      return jsonResponse({
        resourceId: "f1",
        resourceName: "Alpha",
        month: today.slice(0, 7),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        setupMissing: [],
        days: [],
      });
    }
    return jsonResponse({ error: { code: "NOT_MOCKED", message: path } }, 404);
  }) as typeof fetch;
  const React = await env.installReact();
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchManagePage } = await import("../packages/frontend/src/pitch/PitchManagePage.tsx");
  const { BrowserRouter } = await import("react-router-dom");
  try {
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(BrowserRouter, null, React.createElement(PitchManagePage)),
      ),
    );
    await waitFor(() => assert.ok(view.getByLabelText("Calendar field")));
    await waitFor(() => assert.ok(dayCalls.length >= 1));
    await new Promise((resolve) => setTimeout(resolve, 80));
    const monthsBefore = monthCalls.length;
    maxInflight = 0;
    dayCalls.length = 0;
    fireEvent.change(view.getByLabelText("Calendar field"), { target: { value: "ALL_FIELDS" } });
    await waitFor(() => assert.ok(view.getAllByText(/could not be loaded/).length === 1));
    // Only the selected date, only active fields, never the archived one, no month read.
    assert.deepEqual([...new Set(dayCalls.map((call) => call.split("@")[1]))], [today]);
    assert.ok(!dayCalls.some((call) => call.startsWith("f5")), "archived field is not read");
    assert.equal(monthCalls.length, monthsBefore, "all-fields mode loads no month");
    assert.equal(maxInflight, 3, "four active fields are read three at a time");
    // Bravo failed: it is reported as failed, never shown as an empty or available day.
    await waitFor(() => assert.equal(view.getAllByText(/Confirmed · unpaid/).length, 3));
    assert.equal(view.queryByText(/Bravo.*available/), null);

    // Moving away and back discards the pending response for the date that was left.
    holdFirstDate = true;
    fireEvent.click(view.getByRole("button", { name: "Next day" }));
    await waitFor(() => assert.ok(pending.has("f1")));
    fireEvent.click(view.getByRole("button", { name: "Previous day" }));
    await waitFor(() => assert.ok(view.getAllByText(/Confirmed · unpaid/).length >= 3));
    assert.equal(heldSignal?.aborted, true, "the read for the left date is aborted on the wire");
    pending.get("f1")?.(
      jsonResponse(
        day("f1", "Alpha", tomorrow, [
          {
            status: "BLOCKED",
            blockId: "stale",
            startsAt: `${tomorrow}T12:00:00.000Z`,
            endsAt: `${tomorrow}T13:00:00.000Z`,
            reason: "STALE_MARKER",
          },
        ]),
      ),
    );
    await new Promise((resolve) => setTimeout(resolve, 60));
    assert.equal(view.queryByText(/stale_marker/), null, "a response for a left date is not shown");

    // Retrying the failed field reads only that field.
    bravoFails = false;
    dayCalls.length = 0;
    fireEvent.click(view.getByRole("button", { name: "Retry Bravo" }));
    await waitFor(() => assert.equal(view.queryAllByText(/could not be loaded/).length, 0));
    assert.deepEqual(dayCalls, [`f2@${today}`]);

    // An individual field stays operable.
    fireEvent.click(view.getByRole("button", { name: "Open Charlie to manage its day" }));
    await waitFor(() =>
      assert.equal((view.getByLabelText("Calendar field") as HTMLSelectElement).value, "f3"),
    );
    assert.ok(view.getByRole("button", { name: "Add phone reservation or block" }));
  } finally {
    cleanup();
    env.restore();
  }
});
