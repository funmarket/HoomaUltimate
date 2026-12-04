import assert from "node:assert/strict";
import test from "node:test";
import { calendarFields } from "./helpers/pitch-owner-calendar-fixture.js";
import {
  pitchCalendarDateLabel,
  shiftPitchCalendarMonth,
  pitchCalendarToday,
} from "../packages/frontend/src/pitch/pitch-calendar-time.js";

test("a delayed mutation refresh cannot replace the owner's newly selected calendar date", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "FormData",
  ];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const originalFetch = globalThis.fetch;
  const today = pitchCalendarToday("Africa/Tunis");
  const nextDate = `${shiftPitchCalendarMonth(today.slice(0, 7), 1)}-01`;
  let releaseMutationMonth!: (response: Response) => void;
  let releaseMutationDay!: (response: Response) => void;
  let mutationRefreshCount = 0;
  let resolveMutationRefreshStarted!: () => void;
  const mutationRefreshStarted = new Promise<void>(
    (resolve) => (resolveMutationRefreshStarted = resolve),
  );
  let mutationRefreshPending = false;
  let finishBlock!: (response: Response) => void;
  const blockWrites: unknown[] = [];
  let cleanupRenderedView: (() => void) | undefined;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/blocks") && init?.method === "POST") {
      blockWrites.push(JSON.parse(String(init.body)));
      return new Promise<Response>((resolve) => {
        finishBlock = (response) => {
          mutationRefreshPending = true;
          resolve(response);
        };
      });
    }
    if (url.pathname.endsWith("/calendar/month")) {
      if (mutationRefreshPending) {
        mutationRefreshCount += 1;
        if (mutationRefreshCount === 2) {
          mutationRefreshPending = false;
          resolveMutationRefreshStarted();
        }
        return new Promise<Response>((resolve) => (releaseMutationMonth = resolve));
      }
      const resourceId = url.pathname.includes("field-2") ? "field-2" : "field-1";
      return Response.json(monthResponse(resourceId, today, nextDate, 1));
    }
    if (url.pathname.endsWith("/calendar/day")) {
      const date = url.searchParams.get("date") ?? today;
      if (mutationRefreshPending) {
        mutationRefreshCount += 1;
        if (mutationRefreshCount === 2) {
          mutationRefreshPending = false;
          resolveMutationRefreshStarted();
        }
        return new Promise<Response>((resolve) => (releaseMutationDay = resolve));
      }
      const resourceId = url.pathname.includes("field-2") ? "field-2" : "field-1";
      return Response.json(dayResponse(resourceId, date));
    }
    return Response.json({});
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render } = await import("@testing-library/react");
    cleanupRenderedView = cleanup;
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchOwnerCalendar } =
      await import("../packages/frontend/src/pitch/PitchOwnerCalendar.tsx");
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchOwnerCalendar, {
          placeId: "place-1",
          venueTimeZone: "Africa/Tunis",
          managedResources: { status: "ready", items: calendarFields },
        }),
      ),
    );
    await view.findByRole("button", {
      name: new RegExp(`${pitchCalendarDateLabel(today)}.*1 available`),
    });
    fireEvent.click(view.getByRole("button", { name: "Add phone reservation or block" }));
    fireEvent.change(view.getByLabelText("Start time"), { target: { value: "10:00" } });
    fireEvent.change(view.getByLabelText("End time"), { target: { value: "11:00" } });
    fireEvent.click(view.getByRole("button", { name: "Record phone reservation" }));
    assert.ok(
      view.getByRole<HTMLButtonElement>("button", { name: "Add phone reservation or block" })
        .disabled,
    );
    assert.ok(view.getByRole<HTMLButtonElement>("button", { name: "Saving…" }).disabled);
    assert.equal(blockWrites.length, 1);
    assert.deepEqual(blockWrites[0], {
      startsAt: `${today}T09:00:00.000Z`,
      endsAt: `${today}T10:00:00.000Z`,
      reason: "PHONE_RESERVATION",
    });
    finishBlock(Response.json([], { status: 201 }));
    await mutationRefreshStarted;
    fireEvent.click(view.getByRole("button", { name: "Next month" }));
    fireEvent.change(view.getByLabelText("Calendar field"), { target: { value: "field-2" } });
    await view.findByRole("button", { name: new RegExp(pitchCalendarDateLabel(nextDate)) });
    releaseMutationMonth(Response.json(monthResponse("field-1", today, nextDate, 99)));
    releaseMutationDay(Response.json(dayResponse("field-1", today)));
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.match(
      view.getByRole("heading", { name: pitchCalendarDateLabel(nextDate) }).textContent ?? "",
      /./,
    );
    assert.ok(view.getByRole("button", { name: new RegExp(pitchCalendarDateLabel(nextDate)) }));
    assert.equal((view.getByLabelText("Calendar field") as HTMLSelectElement).value, "field-2");
    assert.equal(
      view.queryByRole("button", {
        name: new RegExp(`${pitchCalendarDateLabel(today)}.*99 available`),
      }),
      null,
    );
  } finally {
    cleanupRenderedView?.();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});

function monthResponse(
  resourceId: string,
  today: string,
  nextDate: string,
  availableCount: number,
) {
  return {
    resourceId,
    resourceName: resourceId === "field-1" ? "North field" : "Indoor field",
    month: today.slice(0, 7),
    timeZone: "Africa/Tunis",
    bookable: true,
    unavailableReason: null,
    days: [today, nextDate].map((date) => ({
      date,
      availableCount,
      reservedCount: 0,
      reservedUnpaidCount: 0,
      reservedPaidCount: 0,
      confirmedFreeCount: 0,
      completedCount: 0,
      blockedCount: 0,
      closed: false,
    })),
  };
}

function dayResponse(resourceId: string, date: string) {
  return {
    resourceId,
    resourceName: resourceId === "field-1" ? "North field" : "Indoor field",
    date,
    timeZone: "Africa/Tunis",
    bookable: true,
    unavailableReason: null,
    slots: [],
  };
}
