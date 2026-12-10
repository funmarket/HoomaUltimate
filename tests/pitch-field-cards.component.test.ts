import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith(".css")) return { format: "module", shortCircuit: true, source: "" };
    return nextLoad(url, context);
  },
});

test("field cards show each field's real attributes and select a field on tap", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
  ]) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, within } = await import("@testing-library/react");
  const { PitchFieldCards } = await import("../packages/frontend/src/pitch/PitchFieldCards.tsx");
  const fields = [
    {
      resourceId: "f1",
      name: "North field",
      amountMinor: 12_000,
      currency: "TND",
      format: "FIVE_V_FIVE",
      surfaceType: "ARTIFICIAL_TURF",
      environment: "OUTDOOR",
      floodlit: true,
      slotDurationMinutes: 90,
    },
    {
      resourceId: "f2",
      name: "Indoor hall",
      amountMinor: 20_000,
      currency: "TND",
      format: "SEVEN_V_SEVEN",
      surfaceType: "HARD_SURFACE",
      environment: "INDOOR",
      floodlit: false,
      slotDurationMinutes: 60,
    },
  ] as const;
  const picked: string[] = [];
  const view = render(
    React.createElement(PitchFieldCards, {
      fields,
      selectedResourceId: "f1",
      onSelect: (id: string) => picked.push(id),
    }),
  );
  const north = view.getByRole("button", { name: /North field/ });
  assert.equal(north.getAttribute("aria-pressed"), "true");
  for (const text of ["5 a side", "Artificial turf", "Outdoor", "Floodlit", "90 min", "Selected"]) {
    assert.ok(within(north).getByText(text), text);
  }
  assert.ok(within(north).getByText(/From 12 TND \/ hour/));
  const hall = view.getByRole("button", { name: /Indoor hall/ });
  assert.equal(hall.getAttribute("aria-pressed"), "false");
  assert.equal(within(hall).queryByText("Floodlit"), null);
  assert.equal(within(hall).queryByText("Selected"), null);
  assert.ok(within(hall).getByText("7 a side"));
  assert.ok(within(hall).getByText("Hard surface"));
  fireEvent.click(hall);
  assert.deepEqual(picked, ["f2"]);
  cleanup();
});

test("a field chosen on a card selects that field in the booking picker and reports changes back", async () => {
  const { JSDOM } = await import("jsdom");
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/pitch/place-1",
  });
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Element",
    "Node",
    "Event",
  ]) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    const resourceId = url.pathname.includes("/field-2/") ? "field-2" : "field-1";
    if (url.pathname.endsWith("/calendar/month")) {
      return Response.json({
        resourceId,
        resourceName: resourceId,
        month: url.searchParams.get("month"),
        timeZone: "Africa/Tunis",
        days: [],
      });
    }
    return Response.json({
      resourceId,
      resourceName: resourceId,
      date: url.searchParams.get("date"),
      timeZone: "Africa/Tunis",
      slots: [],
    });
  }) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const { cleanup, fireEvent, render, waitFor } = await import("@testing-library/react");
    const { MemoryRouter } = await import("react-router-dom");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchPlaceAvailability } =
      await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
    const resources = [
      { resourceId: "field-1", name: "North field" },
      { resourceId: "field-2", name: "Indoor hall" },
    ];
    const reported: string[] = [];
    const onResourceChange = (id: string) => reported.push(id);
    const mount = (requestedResourceId: string) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(
          MemoryRouter,
          null,
          React.createElement(PitchPlaceAvailability, {
            placeId: "place-1",
            placeName: "Venue",
            timeZone: "Africa/Tunis",
            resources,
            requestedResourceId,
            onResourceChange,
          }),
        ),
      );
    const view = render(mount(""));
    const select = view.getByRole("combobox", { name: "Select field" }) as HTMLSelectElement;
    assert.equal(select.value, "field-1");
    assert.equal(reported.at(-1), "field-1");
    view.rerender(mount("field-2"));
    await waitFor(() => assert.equal(select.value, "field-2"));
    fireEvent.change(select, { target: { value: "field-1" } });
    await waitFor(() => assert.equal(reported.at(-1), "field-1"));
    cleanup();
  } finally {
    globalThis.fetch = originalFetch;
  }
});
