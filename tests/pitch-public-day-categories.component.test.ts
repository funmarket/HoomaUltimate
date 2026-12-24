import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

test("public day schedule shows one category at a time, defaulting to Available", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  const globals = ["window", "document", "navigator", "HTMLElement", "Element", "Node", "Event"];
  for (const key of globals) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render } = await import("@testing-library/react");
  const { PitchPublicCalendarDaySchedule } =
    await import("../packages/frontend/src/pitch/PitchPublicCalendarDaySchedule.tsx");
  const timed = (status: string, hour: number, extra = {}) => ({
    status,
    startsAt: `2030-01-01T${String(hour).padStart(2, "0")}:00:00.000Z`,
    endsAt: `2030-01-01T${String(hour + 1).padStart(2, "0")}:00:00.000Z`,
    localStart: `${String(hour).padStart(2, "0")}:00`,
    localEnd: `${String(hour + 1).padStart(2, "0")}:00`,
    durationMinutes: 60,
    ...extra,
  });
  const schedule = {
    resourceId: "f1",
    resourceName: "Field A",
    date: "2030-01-01",
    timeZone: "Africa/Tunis",
    slots: [
      timed("ELAPSED", 8),
      timed("OCCUPIED", 9),
      timed("BLOCKED", 10),
      timed("AVAILABLE", 11, { hourlyRateMinor: 1000, slotPriceMinor: 1000, currency: "TND" }),
      timed("AVAILABLE", 12, { hourlyRateMinor: 1000, slotPriceMinor: 1000, currency: "TND" }),
    ],
  };
  const view = render(
    React.createElement(PitchPublicCalendarDaySchedule, {
      onReserve: () => undefined,
      schedule: schedule as never,
      loading: false,
    }),
  );
  try {
    const tab = (name: string) => view.getByRole("tab", { name });
    assert.equal(tab("Available").getAttribute("aria-selected"), "true");
    assert.deepEqual(
      view.getAllByRole("button", { name: /SCORE UR SPOT/ }).length,
      2,
      "only bookable slots offer a reservation link",
    );
    assert.equal(view.queryByText("Past time"), null);
    assert.equal(view.queryByText("Blocked"), null);

    fireEvent.click(tab("Reserved"));
    assert.ok(view.getByText("09:00–10:00"));
    assert.equal(view.queryByRole("button", { name: /SCORE UR SPOT/ }), null);
    assert.equal(view.queryByText("11:00–12:00"), null);

    fireEvent.click(tab("Unavailable"));
    assert.deepEqual(
      view.getAllByText(/^\d\d:00–\d\d:00$/).map((node) => node.textContent),
      ["08:00–09:00", "10:00–11:00"],
    );

    view.rerender(
      React.createElement(PitchPublicCalendarDaySchedule, {
        onReserve: () => undefined,
        schedule: { ...schedule, slots: [timed("ELAPSED", 8)] } as never,
        loading: false,
      }),
    );
    fireEvent.click(tab("Available"));
    assert.ok(view.getByText(/No available times/));
  } finally {
    cleanup();
    dom.window.close();
  }
});
