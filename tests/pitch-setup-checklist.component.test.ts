import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { render as renderType, waitFor as waitForType } from "@testing-library/react";

type Field = { id: string; name: string; baseRateMinor: number | null; currency: string | null };
type Props = {
  placeId: string;
  countryCode: string | null;
  timeZone: string | null;
  resources: Field[] | null;
  scheduleVersion?: number;
};

const resource = (field: Field) => ({
  ...field,
  placeId: "place-1",
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 60,
  archivedAt: null,
});

async function withChecklist(
  scheduleWindows: Record<string, number>,
  run: (ctx: {
    render: (props: Props) => {
      view: ReturnType<typeof renderType>;
      rerender: (props: Props) => void;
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
    const schedule = /\/resources\/([^/]+)\/schedule$/.exec(path);
    const count = schedule ? (scheduleWindows[schedule[1]!] ?? 0) : 0;
    return new Response(
      JSON.stringify(
        Array.from({ length: count }, (_, index) => ({
          id: `w${index}`,
          weekday: "MONDAY",
          startMinute: 480,
          endMinute: 1200,
        })),
      ),
      { status: 200, headers: { "content-type": "application/json" } },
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
    const element = ({ resources, ...props }: Props) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchSetupChecklist, {
          ...props,
          resources: (resources ? resources.map(resource) : null) as never,
        }),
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

const north = (overrides: Partial<Field> = {}): Field => ({
  id: "f1",
  name: "North",
  baseRateMinor: null,
  currency: null,
  ...overrides,
});

test("setup checklist reflects location, pricing and opening-hours state without implying reservations are unrestricted", async () => {
  await withChecklist({ f1: 0 }, async ({ render, waitFor }) => {
    const { view } = render({
      placeId: "place-1",
      countryCode: "TN",
      timeZone: null,
      resources: [north()],
    });
    await waitFor(() => assert.ok(view.container.querySelector('[data-setup-row="hours"]')));
    const location = rowState(view.container, "location");
    assert.equal(location.done, "false");
    assert.match(location.text, /Venue location details/);
    assert.doesNotMatch(location.text, /time zone|country/i, "no technical wording");
    assert.equal(rowState(view.container, "fields").done, "true");
    assert.match(rowState(view.container, "pricing").text, /North/);
    assert.equal(rowState(view.container, "hours").done, "false");
    const intro = view.container.textContent ?? "";
    assert.match(intro, /approved Pitch, an active field and the venue location details/);
  });
});

test("setup checklist re-derives from reloaded fields without refetching known schedules", async () => {
  await withChecklist({ f1: 3 }, async ({ render, waitFor, calls }) => {
    const base = { placeId: "place-1", countryCode: "TN", timeZone: "Africa/Tunis" };
    const { view, rerender } = render({ ...base, resources: [north()] });
    await waitFor(() => assert.equal(rowState(view.container, "pricing").done, "false"));
    assert.equal(rowState(view.container, "hours").done, "true");
    assert.equal(calls.length, 1);
    rerender({ ...base, resources: [north({ baseRateMinor: 40_000, currency: "TND" })] });
    await waitFor(() => assert.equal(rowState(view.container, "pricing").done, "true"));
    assert.equal(calls.length, 1, "pricing changes must not re-request schedules");
  });
});

test("setup checklist marks fields as to do when the venue has none and makes no requests", async () => {
  await withChecklist({}, async ({ render, waitFor, calls }) => {
    const { view } = render({
      placeId: "place-1",
      countryCode: "TN",
      timeZone: "Africa/Tunis",
      resources: [],
    });
    await waitFor(() => assert.ok(view.container.querySelector('[data-setup-row="fields"]')));
    assert.equal(rowState(view.container, "fields").done, "false");
    assert.equal(rowState(view.container, "hours").done, "false");
    assert.equal(calls.length, 0);
  });
});

test("setup checklist never shows one venue's setup under another venue", async () => {
  await withChecklist({ f1: 2, f2: 0 }, async ({ render, waitFor, calls }) => {
    const { view, rerender } = render({
      placeId: "place-1",
      countryCode: "TN",
      timeZone: "Africa/Tunis",
      resources: [north()],
    });
    await waitFor(() => assert.ok(view.container.querySelector('[data-setup-row="hours"]')));
    rerender({ placeId: "place-2", countryCode: null, timeZone: null, resources: null });
    assert.ok(!view.container.querySelector("[data-setup-row]"), "no rows from the previous venue");
    assert.ok(view.getByText(/Loading setup/));
    rerender({
      placeId: "place-2",
      countryCode: null,
      timeZone: null,
      resources: [north({ id: "f2", name: "South" })],
    });
    await waitFor(() => assert.ok(view.container.querySelector('[data-setup-row="hours"]')));
    assert.match(rowState(view.container, "hours").text, /South/);
    assert.ok(calls.some((path) => path.includes("/place-2/resources/f2/schedule")));
  });
});

test("setup checklist re-reads cached schedules only when the schedule version changes", async () => {
  const windows: Record<string, number> = { f1: 0 };
  await withChecklist(windows, async ({ render, waitFor, calls }) => {
    const base = {
      placeId: "place-1",
      countryCode: "TN",
      timeZone: "Africa/Tunis",
      resources: [north({ baseRateMinor: 40_000, currency: "TND" })],
    };
    const { view, rerender } = render({ ...base, scheduleVersion: 0 });
    await waitFor(() => assert.equal(rowState(view.container, "hours").done, "false"));
    windows.f1 = 4;
    rerender({ ...base, scheduleVersion: 0 });
    assert.equal(calls.length, 1, "same version keeps the cached count");
    rerender({ ...base, scheduleVersion: 1 });
    await waitFor(() => assert.equal(rowState(view.container, "hours").done, "true"));
    assert.equal(calls.length, 2);
  });
});
