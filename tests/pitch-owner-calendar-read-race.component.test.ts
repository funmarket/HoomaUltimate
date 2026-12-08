import { pitchOperationsHost } from "./helpers/pitch-operations-host.ts";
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
  const releaseReads: Array<(month: PitchOwnerCalendarMonth) => void> = [];
  const api = {
    getOwnerCalendarMonth: () =>
      new Promise<PitchOwnerCalendarMonth>((resolve) => releaseReads.push(resolve)),
  } as unknown as PitchApi;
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
    const { result, rerender } = renderHook(
      ({ readEpoch }: { readonly readEpoch: number }) =>
        usePitchOwnerCalendarMonth(
          api,
          "place-1",
          "field-1",
          "2026-12",
          protectedError,
          setError,
          readEpoch,
        ),
      { initialProps: { readEpoch: 0 } },
    );
    await waitFor(() => assert.equal(releaseReads.length, 1));

    const refreshed = monthData(7);
    rerender({ readEpoch: 1 });
    await waitFor(() => assert.equal(releaseReads.length, 2));
    await act(async () => {
      releaseReads[0]!(monthData(99));
      await Promise.resolve();
    });
    assert.notEqual(result.current.monthData?.days[0]?.availableCount, 99);
    await act(async () => {
      releaseReads[1]!(refreshed);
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

test("a failed mutation refresh reports an error and releases the loading state", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  let calls = 0;
  const api = {
    getOwnerCalendarMonth: () => {
      calls += 1;
      if (calls === 1) return Promise.resolve(monthData(1));
      if (calls === 2) return Promise.reject(new Error("refresh unavailable"));
      return Promise.resolve(monthData(3));
    },
  } as unknown as PitchApi;
  const errors: string[] = [];
  const protectedError = (_reason: unknown, fallback: string) => fallback;
  const setError = (message: string) => errors.push(message);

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
    const { cleanup, renderHook, waitFor } = await import("@testing-library/react");
    const { usePitchOwnerCalendarMonth } =
      await import("../packages/frontend/src/pitch/usePitchOwnerCalendarData.ts");
    const { result, rerender } = renderHook(
      ({ readEpoch }: { readonly readEpoch: number }) =>
        usePitchOwnerCalendarMonth(
          api,
          "place-1",
          "field-1",
          "2026-12",
          protectedError,
          setError,
          readEpoch,
        ),
      { initialProps: { readEpoch: 0 } },
    );
    await waitFor(() => assert.equal(result.current.monthData?.days[0]?.availableCount, 1));
    rerender({ readEpoch: 1 });
    await waitFor(() => assert.equal(result.current.loadingMonth, false));

    assert.equal(result.current.monthData, null);
    assert.equal(errors.at(-1), "Unable to load the Pitch calendar");
    rerender({ readEpoch: 2 });
    await waitFor(() => assert.equal(result.current.monthData?.days[0]?.availableCount, 3));
    assert.equal(result.current.loadingMonth, false);
    assert.equal(errors.at(-1), "");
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
