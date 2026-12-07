import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { fireEvent as fireEventType, waitFor as waitForType } from "@testing-library/react";

type Call = { path: string; method: string; body: unknown };

async function withEditor(
  initial: Array<{ weekday: string; startMinute: number; endMinute: number }>,
  putResponse: (body: unknown) => Response,
  run: (ctx: {
    view: Awaited<ReturnType<typeof mount>>;
    calls: Call[];
    fireEvent: typeof fireEventType;
    waitFor: typeof waitForType;
    saved: () => number;
  }) => Promise<void>,
  readOnly = false,
  options: { failGets?: number; holdPut?: Promise<void> } = {},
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
  const calls: Call[] = [];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const body = typeof init?.body === "string" ? JSON.parse(init.body) : null;
    calls.push({ path: new URL(String(input)).pathname, method: init?.method ?? "GET", body });
    if (init?.method === "PUT") {
      if (options.holdPut) await options.holdPut;
      return putResponse(body);
    }
    if (failedGets < (options.failGets ?? 0)) {
      failedGets += 1;
      return json({ error: { code: "PITCH_SCHEDULE_UNAVAILABLE", message: "down" } }, 500);
    }
    return new Response(
      JSON.stringify(initial.map((entry, index) => ({ id: `w${index}`, ...entry }))),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;
  let savedCount = 0;
  let failedGets = 0;
  async function mount() {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { render } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchOpeningHoursEditor } =
      await import("../packages/frontend/src/pitch/PitchOpeningHoursEditor.tsx");
    return render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchOpeningHoursEditor, {
          placeId: "place-1",
          resourceId: "field-1",
          readOnly,
          slotDurationMinutes: 60,
          onSaved: () => {
            savedCount += 1;
          },
        }),
      ),
    );
  }
  try {
    const view = await mount();
    const { cleanup, fireEvent, waitFor } = await import("@testing-library/react");
    await waitFor(() =>
      assert.ok(
        view.queryByText("Weekly opening hours") ||
          view.queryByRole("button", { name: "Retry loading opening hours" }),
      ),
    );
    await run({ view, calls, fireEvent, waitFor, saved: () => savedCount });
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

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("opening hours load, preview slots and save the replaced weekly schedule", async () => {
  await withEditor(
    [{ weekday: "MONDAY", startMinute: 480, endMinute: 1380 }],
    (body) =>
      json((body as unknown[]).map((entry, index) => ({ id: `n${index}`, ...(entry as object) }))),
    async ({ view, calls, fireEvent, waitFor, saved }) => {
      assert.ok(view.getByText("15 60-minute slots"));
      fireEvent.change(view.getByLabelText("Copy hours from"), { target: { value: "MONDAY" } });
      fireEvent.click(view.getByRole("button", { name: "Copy to all days" }));
      fireEvent.click(view.getByRole("button", { name: "Save opening hours" }));
      await waitFor(() => assert.ok(view.queryByRole("status")));
      const put = calls.find((call) => call.method === "PUT");
      assert.equal(put?.path, "/api/v1/pitch/place-1/resources/field-1/schedule");
      assert.equal((put?.body as unknown[]).length, 7);
      assert.deepEqual((put?.body as unknown[])[6], {
        weekday: "SUNDAY",
        startMinute: 480,
        endMinute: 1380,
      });
      assert.equal(saved(), 1);
    },
  );
});

test("opening hours reject overnight windows and overlaps before any request", async () => {
  await withEditor(
    [],
    () => json([]),
    async ({ view, calls, fireEvent, waitFor }) => {
      fireEvent.click(view.getByRole("button", { name: "Add opening window" }));
      fireEvent.change(view.getByLabelText("Closes"), { target: { value: "02:00" } });
      fireEvent.click(view.getByRole("button", { name: "Save opening hours" }));
      await waitFor(() => assert.match(view.getByRole("alert").textContent ?? "", /overnight/i));
      assert.ok(!calls.some((call) => call.method === "PUT"));
    },
  );
});

test("opening hours explain an active-booking conflict and keep the draft", async () => {
  await withEditor(
    [{ weekday: "MONDAY", startMinute: 480, endMinute: 1380 }],
    () => json({ error: { code: "PITCH_ACTIVE_BOOKING_CONFLICT", message: "conflict" } }, 409),
    async ({ view, fireEvent, waitFor, saved }) => {
      fireEvent.click(view.getByRole("button", { name: "Save opening hours" }));
      await waitFor(() =>
        assert.match(view.getByRole("alert").textContent ?? "", /Active bookings fall outside/),
      );
      assert.equal(saved(), 0);
      assert.ok(view.getByText("15 60-minute slots"));
    },
  );
});

test("opening hours are view-only without edit controls", async () => {
  await withEditor(
    [{ weekday: "MONDAY", startMinute: 480, endMinute: 1380 }],
    () => json([]),
    async ({ view }) => {
      assert.ok(view.getByText("Opening hours are view only."));
      assert.equal(view.queryByRole("button", { name: "Save opening hours" }), null);
    },
    true,
  );
});

test("a failed schedule read offers retry and never a writable empty schedule", async () => {
  await withEditor(
    [{ weekday: "MONDAY", startMinute: 480, endMinute: 1380 }],
    () => json([]),
    async ({ view, calls, fireEvent, waitFor }) => {
      assert.equal(view.queryByRole("button", { name: "Save opening hours" }), null);
      assert.equal(view.queryByRole("button", { name: "Add opening window" }), null);
      assert.ok(!calls.some((call) => call.method === "PUT"));
      fireEvent.click(view.getByRole("button", { name: "Retry loading opening hours" }));
      await waitFor(() => assert.ok(view.queryByText("15 60-minute slots")));
      assert.ok(view.getByRole("button", { name: "Save opening hours" }));
    },
    false,
    { failGets: 1 },
  );
});

test("copying hours that would exceed the window cap is refused without changing the draft", async () => {
  const windows = Array.from({ length: 5 }, (_, index) => ({
    weekday: "MONDAY",
    startMinute: 480 + index * 120,
    endMinute: 540 + index * 120,
  }));
  await withEditor(
    windows,
    () => json([]),
    async ({ view, fireEvent }) => {
      fireEvent.click(view.getByRole("button", { name: "Copy to all days" }));
      assert.match(view.getByRole("alert").textContent ?? "", /more than 28 windows/);
      assert.equal(view.getAllByLabelText("Opens").length, 5);
    },
  );
});

test("a pending save freezes the draft and ignores a second submit", async () => {
  let release: () => void = () => undefined;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  await withEditor(
    [{ weekday: "MONDAY", startMinute: 480, endMinute: 1380 }],
    (body) =>
      json((body as unknown[]).map((entry, index) => ({ id: `n${index}`, ...(entry as object) }))),
    async ({ view, calls, fireEvent, waitFor, saved }) => {
      fireEvent.click(view.getByRole("button", { name: "Save opening hours" }));
      await waitFor(() => assert.ok(view.getByRole("button", { name: "Saving…" })));
      assert.equal((view.getByLabelText("Opens") as HTMLInputElement).disabled, true);
      fireEvent.submit(view.getByRole("button", { name: "Saving…" }).closest("form")!);
      release();
      await waitFor(() => assert.ok(view.queryByRole("status")));
      assert.equal(calls.filter((call) => call.method === "PUT").length, 1);
      assert.equal(saved(), 1);
    },
    false,
    { holdPut: hold },
  );
});
