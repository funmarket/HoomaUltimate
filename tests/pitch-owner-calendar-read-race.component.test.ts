import assert from "node:assert/strict";
import test from "node:test";
import type { PitchOwnerCalendarMonth } from "@hooma/contracts/pitch";
import type { PitchApi } from "../packages/frontend/src/pitch/api.js";

test("an ordinary calendar read cannot overwrite data refreshed after a mutation", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  let releaseRead!: (month: PitchOwnerCalendarMonth) => void;
  const api = {
    getOwnerCalendarMonth: () =>
      new Promise<PitchOwnerCalendarMonth>((resolve) => (releaseRead = resolve)),
  } as unknown as PitchApi;
  const readEpoch = { current: 0 };
  const protectedError = (_reason: unknown, fallback: string) => fallback;
  const setError = () => undefined;

  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { act, cleanup, renderHook, waitFor } = await import("@testing-library/react");
    const { usePitchOwnerCalendarMonth } =
      await import("../packages/frontend/src/pitch/usePitchOwnerCalendarData.ts");
    const { result } = renderHook(() =>
      usePitchOwnerCalendarMonth(
        api,
        "place-1",
        "field-1",
        "2026-12",
        protectedError,
        setError,
        readEpoch,
      ),
    );
    await waitFor(() => assert.equal(typeof releaseRead, "function"));

    const refreshed = monthData(7);
    act(() => {
      readEpoch.current += 1;
      result.current.setMonthData(refreshed);
    });
    await act(async () => {
      releaseRead(monthData(99));
      await Promise.resolve();
    });

    assert.equal(result.current.monthData, refreshed);
    cleanup();
  } finally {
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    if (previousReact) Object.defineProperty(globalThis, "React", previousReact);
    else Reflect.deleteProperty(globalThis, "React");
    dom.window.close();
  }
});

function monthData(availableCount: number): PitchOwnerCalendarMonth {
  return {
    resourceId: "field-1",
    resourceName: "North field",
    month: "2026-12",
    timeZone: "Africa/Tunis",
    bookable: true,
    unavailableReason: null,
    days: [
      {
        date: "2026-12-01",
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
