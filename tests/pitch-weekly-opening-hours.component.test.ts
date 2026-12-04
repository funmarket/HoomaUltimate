import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { PitchResourceScheduleEntry } from "../packages/contracts/src/pitch/schedules.js";

const resource = {
  id: "field-1",
  placeId: "place-1",
  name: "North field",
  format: "FIVE_V_FIVE",
  surfaceType: "ARTIFICIAL_TURF",
  environment: "OUTDOOR",
  floodlit: false,
  slotDurationMinutes: 90,
  baseRateMinor: null,
  currency: null,
  archivedAt: null,
};

async function withOwner(
  run: (context: Awaited<ReturnType<typeof ownerHarness>>) => Promise<void>,
) {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/manage?placeId=place-1",
  });
  const keys = [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
    "React",
  ];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value:
        key === "React"
          ? await import("react")
          : (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  try {
    const h = await ownerHarness();
    try {
      await run(h);
    } finally {
      h.cleanup();
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
}

async function ownerHarness() {
  const React = await import("react");
  const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchResourceManager } =
    await import("../packages/frontend/src/pitch/PitchResourceManager.tsx");
  const writes: PitchResourceScheduleEntry[][] = [];
  const reads: string[] = [];
  let saved: PitchResourceScheduleEntry[] = [];
  let refreshes = 0;
  let scheduleWriteRejected = false;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const path = new URL(String(input)).pathname;
    if (path === "/api/v1/pitch/place-1/resources") return Response.json([resource]);
    if (path === "/api/v1/pitch/place-1/resources/field-1/rates") {
      return Response.json({
        resourceId: "field-1",
        baseRateMinor: null,
        currency: null,
        rules: [],
      });
    }
    if (path !== "/api/v1/pitch/place-1/resources/field-1/schedule") {
      throw new Error(`Unexpected route: ${path}`);
    }
    if (init?.method === "PUT") {
      writes.push(JSON.parse(String(init.body)) as PitchResourceScheduleEntry[]);
      if (scheduleWriteRejected) {
        return Response.json(
          { error: { message: "This change conflicts with an active Pitch booking" } },
          { status: 409 },
        );
      }
      saved = writes.at(-1)!;
    } else reads.push(path);
    return Response.json(
      saved.map((window, index) => ({
        ...window,
        id: `window-${index}`,
        createdAt: "2026-12-04T00:00:00.000Z",
        updatedAt: "2026-12-04T00:00:00.000Z",
      })),
    );
  }) as typeof fetch;

  return {
    cleanup,
    fireEvent,
    reads,
    writes,
    waitFor,
    refreshes: () => refreshes,
    rejectScheduleWrite: () => {
      scheduleWriteRejected = true;
    },
    show: (readOnly = false) =>
      render(
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(PitchResourceManager, {
            placeId: "place-1",
            readOnly,
            venueTimeZoneReady: true,
            venueTimeZone: "Africa/Tunis",
            onSetupChanged: () => {
              refreshes += 1;
            },
          }),
        ),
      ),
  };
}

test("a verified Pitch owner can set recurring windows and read them back on remount", () =>
  withOwner(async ({ show, fireEvent, reads, writes, refreshes }) => {
    const view = show();
    fireEvent.click(await view.findByRole("button", { name: "Opening hours" }));
    const addMonday = await view.findByRole("button", { name: "Add Monday opening period" });
    assert.ok(view.getByText(/90-minute rental slots.*Africa\/Tunis/));
    fireEvent.click(addMonday);
    fireEvent.change(view.getByLabelText("Monday period 1 starts"), { target: { value: "07:30" } });
    fireEvent.change(view.getByLabelText("Monday period 1 ends"), { target: { value: "13:30" } });
    fireEvent.click(addMonday);
    fireEvent.change(view.getByLabelText("Monday period 2 starts"), { target: { value: "12:00" } });
    fireEvent.change(view.getByLabelText("Monday period 2 ends"), { target: { value: "22:00" } });
    fireEvent.click(view.getByRole("button", { name: "Save weekly opening hours" }));
    assert.match(view.getByRole("alert").textContent ?? "", /cannot overlap/i);
    assert.equal(writes.length, 0);
    fireEvent.change(view.getByLabelText("Monday period 2 starts"), { target: { value: "16:00" } });
    fireEvent.click(view.getByRole("button", { name: "Copy Monday to Tuesday–Saturday" }));
    fireEvent.click(view.getByRole("button", { name: "Save weekly opening hours" }));
    await view.findByText("Weekly opening hours saved.");
    assert.equal(refreshes(), 1);
    assert.equal(writes.length, 1);
    assert.deepEqual(writes[0]?.slice(0, 2), [
      { weekday: "MONDAY", startMinute: 450, endMinute: 810 },
      { weekday: "MONDAY", startMinute: 960, endMinute: 1320 },
    ]);
    assert.equal(writes[0]?.length, 12);
    assert.ok(writes[0]?.every(({ weekday }) => weekday !== "SUNDAY"));

    view.unmount();
    const reopened = show();
    fireEvent.click(await reopened.findByRole("button", { name: "Opening hours" }));
    assert.equal(
      ((await reopened.findByLabelText("Saturday period 2 ends")) as HTMLInputElement).value,
      "22:00",
    );
    assert.equal(reopened.queryByLabelText("Sunday period 1 starts"), null);
    assert.equal(reads.length, 2);
  }));

test("failed schedule save keeps drafts intact and does not refresh calendar setup", () =>
  withOwner(async ({ show, fireEvent, rejectScheduleWrite, writes, refreshes }) => {
    const view = show();
    fireEvent.click(await view.findByRole("button", { name: "Opening hours" }));
    fireEvent.click(await view.findByRole("button", { name: "Add Sunday opening period" }));
    fireEvent.change(view.getByLabelText("Sunday period 1 starts"), { target: { value: "22:00" } });
    fireEvent.change(view.getByLabelText("Sunday period 1 ends"), { target: { value: "24:00" } });
    rejectScheduleWrite();
    fireEvent.click(view.getByRole("button", { name: "Save weekly opening hours" }));
    await view.findByRole("alert");
    assert.equal(refreshes(), 0);
    assert.deepEqual(writes[0], [{ weekday: "SUNDAY", startMinute: 1320, endMinute: 1440 }]);
    assert.equal((view.getByLabelText("Sunday period 1 ends") as HTMLInputElement).value, "24:00");
    fireEvent.click(view.getByRole("button", { name: "Remove Sunday period 1" }));
    assert.equal(view.queryByLabelText("Sunday period 1 starts"), null);
    view.unmount();
    assert.equal(
      (await show(true).findByRole("button", { name: "View rates" })).textContent,
      "View rates",
    );
  }));

test("field pricing previews slot prices without treating zero as unconfigured", () =>
  withOwner(async ({ show, fireEvent }) => {
    const view = show();
    fireEvent.click(await view.findByRole("button", { name: "Manage rates" }));
    const hourly = await view.findByLabelText("Base hourly rate");
    fireEvent.change(hourly, { target: { value: "60" } });
    assert.match(view.getByText(/Estimated base price/).textContent ?? "", /90 TND/);
    fireEvent.change(hourly, { target: { value: "0" } });
    assert.match(view.getByText(/Estimated base price/).textContent ?? "", /0 TND/);
  }));
