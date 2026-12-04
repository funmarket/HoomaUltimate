import assert from "node:assert/strict";
import test from "node:test";

for (const change of ["field", "venue", "week"] as const) {
  test(`obsolete ${change} responses cannot replace current availability or errors`, async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2030-06-07T06:00Z") });
    const { JSDOM } = await import("jsdom");
    const dom = new JSDOM("<html><body></body></html>", { url: "http://localhost" });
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
    const before = new Map(keys.map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
    for (const key of keys.slice(0, -1))
      Object.defineProperty(globalThis, key, {
        configurable: true,
        writable: true,
        value: dom.window[key as keyof typeof dom.window],
      });
    const React = await import("react");
    Object.defineProperty(globalThis, "React", { configurable: true, value: React });
    const previousFetch = globalThis.fetch;
    const pending: { url: URL; resolve: (r: Response) => void }[] = [];
    globalThis.fetch = async (input) =>
      new Promise<Response>((resolve) => pending.push({ url: new URL(String(input)), resolve }));
    const { render, fireEvent, waitFor, act, cleanup } = await import("@testing-library/react");
    try {
      const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
      const { PitchPlaceAvailability } =
        await import("../packages/frontend/src/pitch/PitchPlaceAvailability.tsx");
      const renderPicker = (placeId: string) =>
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://localhost" } },
          React.createElement(PitchPlaceAvailability, {
            placeId,
            timeZone: "Africa/Tunis",
            resources: [
              { resourceId: "a", name: "Field A", hasOpeningHours: true, hasPrice: true },
              { resourceId: "b", name: "Field B", hasOpeningHours: true, hasPrice: true },
            ],
          }),
        );
      const view = render(renderPicker("p"));
      fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
      await waitFor(() => assert.equal(pending.length, 1));
      if (change === "field")
        fireEvent.change(view.getByRole("combobox", { name: "Select field" }), {
          target: { value: "b" },
        });
      if (change === "week") fireEvent.click(view.getByRole("button", { name: "Next week" }));
      if (change === "venue") view.rerender(renderPicker("q"));
      await waitFor(() => assert.equal(pending.length, 2));
      const current = pending[1]!;
      await act(async () => current.resolve(Response.json(feed(current.url))));
      await view.findByRole("button", { name: "Select 10:00–11:00" });
      fireEvent.click(view.getByRole("button", { name: "Select 10:00–11:00" }));
      const href = view.getByRole("link", { name: "Next step" }).getAttribute("href");
      await act(async () =>
        pending[0]!.resolve(Response.json({ message: "Old failed request" }, { status: 503 })),
      );
      assert.equal(view.queryByRole("alert"), null);
      assert.equal(view.getByRole("link", { name: "Next step" }).getAttribute("href"), href);
      if (change === "field") {
        const select = view.getByRole("combobox", { name: "Select field" });
        fireEvent.change(select, { target: { value: "a" } });
        fireEvent.change(select, { target: { value: "b" } });
        await waitFor(() => assert.equal(pending.length, 4));
        assert.ok(view.getByText("Loading availability…"));
        assert.equal(view.queryByRole("button", { name: "Select 10:00–11:00" }), null);
        await act(async () => pending[3]!.resolve(Response.json(feed(pending[3]!.url))));
      }
      // Reopen triggers a real refresh; a removed slot cannot retain its continuation.
      fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
      fireEvent.click(view.getByRole("button", { name: "Book a pitch" }));
      const refreshIndex = change === "field" ? 4 : 2;
      await waitFor(() => assert.equal(pending.length, refreshIndex + 1));
      await act(async () =>
        pending[refreshIndex]!.resolve(Response.json(feed(pending[refreshIndex]!.url, false))),
      );
      await view.findByText("No available times. Try later dates.");
      assert.equal(view.queryByRole("link", { name: "Next step" }), null);
      assert.ok(view.getByText("Notify me if a field time opens"));
    } finally {
      cleanup();
      globalThis.fetch = previousFetch;
      for (const [k, v] of before) {
        if (v) Object.defineProperty(globalThis, k, v);
        else Reflect.deleteProperty(globalThis, k);
      }
      dom.window.close();
    }
  });
}
function feed(url: URL, available = true) {
  const from = url.searchParams.get("from")!;
  const resourceId = url.pathname.split("/").at(-2)!;
  return {
    resourceId,
    resourceName: resourceId === "a" ? "Field A" : "Field B",
    timeZone: "Africa/Tunis",
    slotDurationMinutes: 60,
    bookable: true,
    unavailableReason: null,
    days: Array.from({ length: 7 }, (_, i) => ({
      date: new Date(Date.parse(from + "T12:00Z") + i * 86400000).toISOString().slice(0, 10),
      slots:
        available && i === 0
          ? [
              {
                startsAt: from + "T09:00:00.000Z",
                endsAt: from + "T10:00:00.000Z",
                localStart: "10:00",
                localEnd: "11:00",
                durationMinutes: 60,
                hourlyRateMinor: 10000,
                slotPriceMinor: 10000,
                currency: "TND",
              },
            ]
          : [],
    })),
  };
}
