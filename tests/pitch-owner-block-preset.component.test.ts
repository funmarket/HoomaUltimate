import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("blocking a calendar slot ending at venue midnight keeps the exact server interval", async () => {
  const dom = new JSDOM("<!doctype html><body></body>");
  const keys = ["window", "document", "navigator", "HTMLElement", "Node", "React"];
  const descriptors = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  let dispose: (() => void) | undefined;
  try {
    const React = await import("react");
    for (const key of keys) {
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value: key === "React" ? React : (dom.window as unknown as Record<string, unknown>)[key],
      });
    }
    const { render, fireEvent, cleanup } = await import("@testing-library/react");
    dispose = cleanup;
    const { PitchScheduleBlockEditor } =
      await import("../packages/frontend/src/pitch/PitchScheduleBlockEditor.tsx");
    const saves: unknown[] = [];
    const resource = {
      id: "field-one",
      name: "Field One",
      format: "FIVE_V_FIVE" as const,
      surfaceType: "ARTIFICIAL_TURF" as const,
      environment: "OUTDOOR" as const,
      floodlit: false,
      slotDurationMinutes: 60,
      baseRateMinor: 40_000,
      currency: "TND" as const,
      sortOrder: 0,
      archivedAt: null,
      createdAt: "2026-12-04T00:00:00.000Z",
      updatedAt: "2026-12-04T00:00:00.000Z",
    };
    const props = {
      resources: [resource],
      resourceId: resource.id,
      date: "2030-06-11",
      timeZone: "Africa/Tunis",
      initialStartsAt: "2030-06-11T22:00:00.000Z",
      initialEndsAt: "2030-06-11T23:00:00.000Z",
      saving: false,
      onResourceChange: () => {},
      onDateChange: () => {},
      onSave: (value: unknown) => saves.push(value),
      onCancel: () => {},
    };
    const view = render(React.createElement(PitchScheduleBlockEditor, props));
    const save = view.getByRole("button", { name: "Record phone reservation" });
    assert.equal(view.getByLabelText<HTMLInputElement>("Start time").value, "23:00");
    assert.equal(view.getByLabelText<HTMLInputElement>("End time").value, "00:00");
    fireEvent.click(save);
    assert.deepEqual(saves, [
      {
        resourceId: resource.id,
        date: props.date,
        startsAt: props.initialStartsAt,
        endsAt: props.initialEndsAt,
        reason: "PHONE_RESERVATION",
      },
    ]);
    view.rerender(React.createElement(PitchScheduleBlockEditor, { ...props, date: "2030-06-12" }));
    fireEvent.click(save);
    assert.equal(
      saves.length,
      1,
      "changing the date must not reuse the previous calendar instants",
    );
    assert.match(view.getByRole("alert").textContent ?? "", /End time must be after start time/);
  } finally {
    dispose?.();
    for (const [key, descriptor] of descriptors) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
