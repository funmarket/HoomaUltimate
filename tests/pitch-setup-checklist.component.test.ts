import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { render as renderType, waitFor as waitForType } from "@testing-library/react";

type Field = { id: string; name: string; baseRateMinor: number | null; currency: string | null };

async function withChecklist(
  fieldsByCall: Field[][],
  schedulesByResource: Record<string, number>,
  run: (ctx: {
    render: (props: {
      countryCode: string | null;
      timeZone: string | null;
      refreshKey: number;
    }) => {
      view: ReturnType<typeof renderType>;
      rerender: (props: {
        countryCode: string | null;
        timeZone: string | null;
        refreshKey: number;
      }) => void;
    };
    waitFor: typeof waitForType;
    calls: string[];
  }) => Promise<void>,
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1",
  });
  const keys = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const calls: string[] = [];
  let listCall = 0;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const path = new URL(String(input)).pathname;
    calls.push(path);
    const json = (body: unknown) =>
      new Response(JSON.stringify(body), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const schedule = /\/resources\/([^/]+)\/schedule$/.exec(path);
    if (schedule) {
      return json(
        Array.from({ length: schedulesByResource[schedule[1]!] ?? 0 }, (_, index) => ({
          id: `w${index}`,
          weekday: "MONDAY",
          startMinute: 480,
          endMinute: 1200,
        })),
      );
    }
    const fields = fieldsByCall[Math.min(listCall++, fieldsByCall.length - 1)] ?? [];
    return json(
      fields.map((field) => ({
        ...field,
        placeId: "place-1",
        format: "FIVE_V_FIVE",
        surfaceType: "ARTIFICIAL_TURF",
        environment: "OUTDOOR",
        floodlit: false,
        slotDurationMinutes: 60,
        archivedAt: null,
      })),
    );
  }) as typeof fetch;

  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, render, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchSetupChecklist } =
      await import("../packages/frontend/src/pitch/PitchSetupChecklist.tsx");
    const element = (props: {
      countryCode: string | null;
      timeZone: string | null;
      refreshKey: number;
    }) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchSetupChecklist, { placeId: "place-1", ...props }),
      );
    await run({
      render: (props) => {
        const view = render(element(props));
        return { view, rerender: (next) => view.rerender(element(next)) };
      },
      waitFor,
      calls,
    });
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
}

function rowState(container: HTMLElement, key: string) {
  const row = container.querySelector(`[data-setup-row="${key}"]`);
  return { done: row?.getAttribute("data-setup-done"), text: row?.textContent ?? "" };
}

test("setup checklist reflects backend state for location, pricing and opening hours", async () => {
  await withChecklist(
    [[{ id: "f1", name: "North", baseRateMinor: null, currency: null }]],
    { f1: 0 },
    async ({ render, waitFor }) => {
      const { view } = render({ countryCode: "TN", timeZone: null, refreshKey: 0 });
      await waitFor(() => assert.ok(view.container.querySelector('[data-setup-row="hours"]')));
      const location = rowState(view.container, "location");
      assert.equal(location.done, "false");
      assert.match(location.text, /missing time zone/);
      assert.equal(rowState(view.container, "fields").done, "true");
      const pricing = rowState(view.container, "pricing");
      assert.equal(pricing.done, "false");
      assert.match(pricing.text, /North/);
      const hours = rowState(view.container, "hours");
      assert.equal(hours.done, "false");
      assert.match(hours.text, /North/);
      assert.match(view.container.textContent ?? "", /still record phone reservations/);
    },
  );
});

test("setup checklist re-reads backend state when its refresh key changes", async () => {
  await withChecklist(
    [
      [{ id: "f1", name: "North", baseRateMinor: null, currency: null }],
      [{ id: "f1", name: "North", baseRateMinor: 40_000, currency: "TND" }],
    ],
    { f1: 3 },
    async ({ render, waitFor }) => {
      const { view, rerender } = render({
        countryCode: "TN",
        timeZone: "Africa/Tunis",
        refreshKey: 0,
      });
      await waitFor(() => assert.equal(rowState(view.container, "pricing").done, "false"));
      assert.equal(rowState(view.container, "hours").done, "true");
      rerender({ countryCode: "TN", timeZone: "Africa/Tunis", refreshKey: 1 });
      await waitFor(() => assert.equal(rowState(view.container, "pricing").done, "true"));
      assert.equal(rowState(view.container, "location").done, "true");
    },
  );
});

test("setup checklist marks fields as to do when the venue has none", async () => {
  await withChecklist([[]], {}, async ({ render, waitFor }) => {
    const { view } = render({ countryCode: "TN", timeZone: "Africa/Tunis", refreshKey: 0 });
    await waitFor(() => assert.ok(view.container.querySelector('[data-setup-row="fields"]')));
    assert.equal(rowState(view.container, "fields").done, "false");
    assert.equal(rowState(view.container, "pricing").done, "false");
    assert.equal(rowState(view.container, "hours").done, "false");
  });
});
