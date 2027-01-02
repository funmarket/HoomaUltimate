import assert from "node:assert/strict";
import test from "node:test";
import { pitchOperationsHost } from "./helpers/pitch-operations-host.ts";
import {
  pitchCalendarDateLabel,
  pitchCalendarToday,
} from "../packages/frontend/src/pitch/pitch-calendar-time.js";

test("a slower response for the previous Pitch field cannot overwrite the selected field", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const today = pitchCalendarToday("Africa/Tunis");
  const todayLabel = pitchCalendarDateLabel(today);
  const month = today.slice(0, 7);
  const requests: string[] = [];
  let releaseOldRequest!: () => void;
  const oldResponse = new Promise<Response>((resolve) => {
    releaseOldRequest = () =>
      resolve(new Response(JSON.stringify(monthResponse(1)), { status: 200 }));
  });
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    requests.push(`${url.pathname}${url.search}`);
    if (url.pathname.endsWith("/resources")) {
      return new Response(
        JSON.stringify([
          { id: "field-1", name: "North field", archivedAt: null },
          { id: "field-2", name: "Indoor field", archivedAt: null },
        ]),
        { status: 200 },
      );
    }
    if (url.pathname.endsWith("/calendar/month")) {
      return url.pathname.includes("field-1")
        ? oldResponse
        : new Response(JSON.stringify(monthResponse(7)), { status: 200 });
    }
    return new Response(
      JSON.stringify({
        resourceId: "field-2",
        resourceName: "Indoor field",
        date: url.searchParams.get("date"),
        timeZone: "Africa/Tunis",
        bookable: true,
        unavailableReason: null,
        slots: [],
      }),
      { status: 200 },
    );
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchOwnerCalendar } =
      await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        await pitchOperationsHost(React, PitchOwnerCalendar, {
          placeId: "place-1",
          venueTimeZone: "Africa/Tunis",
        }),
      ),
    );
    fireEvent.click(await view.findByRole("button", { name: "Month view" }));
    await waitFor(() =>
      assert.ok(requests.some((path) => path.includes("resources/field-1/calendar/month"))),
    );
    fireEvent.change(view.getByLabelText("Calendar field"), { target: { value: "field-2" } });
    const currentSummary = await view.findByRole("button", {
      name: new RegExp(`${todayLabel}.*7 available`),
    });
    assert.ok(currentSummary);
    releaseOldRequest();
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.ok(view.getByRole("button", { name: new RegExp(`${todayLabel}.*7 available`) }));
    assert.equal(
      view.queryByRole("button", { name: new RegExp(`${todayLabel}.*1 available`) }),
      null,
    );
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }

  function monthResponse(availableCount: number) {
    return {
      resourceId: "field-1",
      resourceName: "Field response",
      month,
      timeZone: "Africa/Tunis",
      bookable: true,
      unavailableReason: null,
      days: [
        {
          date: today,
          availableCount,
          reservedCount: 0,
          reservedUnpaidCount: 0,
          reservedPaidCount: 0,
          confirmedFreeCount: 0,
          completedCount: 0,
          blockedCount: 0,
          closed: false,
        },
      ],
    };
  }
});
