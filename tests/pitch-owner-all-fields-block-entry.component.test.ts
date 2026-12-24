import assert from "node:assert/strict";
import test from "node:test";
import { installPitchDom, jsonResponse } from "./helpers/pitch-jsdom.ts";
import { pitchOperationsHost } from "./helpers/pitch-operations-host.ts";

const field = (id: string, name: string) => ({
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
  archivedAt: null,
});

test("in All fields, a phone reservation is saved against the field chosen in the editor, not the first field", async (t) => {
  const env = installPitchDom();
  const { pitchCalendarToday } =
    await import("../packages/frontend/src/pitch/pitch-calendar-time.ts");
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-15T10:00:00Z") });
  const today = pitchCalendarToday("Africa/Tunis");
  const posts: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    const method = init?.method ?? "GET";
    if (path.endsWith("/place-1/resources"))
      return jsonResponse([field("f1", "Alpha"), field("f2", "Bravo"), field("f3", "Charlie")]);
    if (path.endsWith("/blocks") && method === "POST") {
      posts.push(path);
      return jsonResponse([], 201);
    }
    if (path.includes("/calendar/day"))
      return jsonResponse({
        resourceId: "x",
        resourceName: "x",
        date: today,
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        setupMissing: [],
        slots: [],
      });
    if (path.includes("/calendar"))
      return jsonResponse({
        resourceId: "x",
        resourceName: "x",
        month: today.slice(0, 7),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        setupMissing: [],
        days: [],
      });
    return jsonResponse({ error: { code: "NOT_MOCKED", message: path } }, 404);
  }) as typeof fetch;
  const React = await env.installReact();
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchOwnerCalendar } =
    await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
  try {
    const host = await pitchOperationsHost(React, PitchOwnerCalendar as never, {
      placeId: "place-1",
      venueTimeZone: "Africa/Tunis",
    });
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        host,
      ),
    );
    await waitFor(() => assert.ok(view.getByLabelText("Calendar field")));
    fireEvent.change(view.getByLabelText("Calendar field"), { target: { value: "ALL_FIELDS" } });
    await waitFor(() => assert.ok(view.getAllByText(/Charlie/).length >= 1));
    fireEvent.click(view.getByRole("button", { name: "Add phone reservation or block" }));
    const picker = view.getByLabelText("Field to block") as HTMLSelectElement;
    assert.equal(picker.value, "f1");
    fireEvent.change(picker, { target: { value: "f3" } });
    assert.equal(
      (view.getByLabelText("Field to block") as HTMLSelectElement).value,
      "f3",
      "the chosen field stays selected",
    );
    fireEvent.change(view.getByLabelText("Start time"), { target: { value: "14:00" } });
    fireEvent.change(view.getByLabelText("End time"), { target: { value: "15:00" } });
    fireEvent.click(view.getByRole("button", { name: "Record phone reservation" }));
    await waitFor(() => assert.equal(posts.length, 1));
    assert.ok(posts[0]!.endsWith("/place-1/resources/f3/blocks"), `saved against ${posts[0]}`);
  } finally {
    cleanup();
    env.restore();
  }
});
