import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("pricing presets, legal increments and preview retain drafts when a combined save fails", async () => {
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
  const React = await import("react");
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: key === "React" ? React : (dom.window as unknown as Record<string, unknown>)[key],
    });
  }

  let rejectRates: "failure" | "stale" | null = "failure";
  const operations: string[] = [];
  const requests: Record<string, unknown>[] = [];
  let serverDuration = 90;
  let serverRevision = "a";
  let serverRate = 53333;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!String(input).endsWith("/pitch/place-1/resources/field-1/rates")) {
      return Response.json({});
    }
    if (init?.method === "PUT") {
      const request = JSON.parse(String(init.body));
      requests.push(request);
      operations.push(`rates:${request.slotDurationMinutes ?? "unchanged"}`);
      if (rejectRates) {
        return Response.json(
          {
            error: {
              code: rejectRates === "stale" ? "PITCH_CONFIGURATION_CHANGED" : "RATE_FAILED",
              message: rejectRates === "stale" ? "Rates changed elsewhere" : "Rate write rejected",
            },
          },
          { status: 409 },
        );
      }
      serverDuration = request.slotDurationMinutes ?? serverDuration;
      serverRate = request.baseRateMinor;
      serverRevision = "c";
      return Response.json({
        baseRateMinor: serverRate,
        currency: request.currency,
        rules: request.rules,
        slotDurationMinutes: serverDuration,
        revision: serverRevision.repeat(64),
      });
    }
    return Response.json({
      baseRateMinor: serverRate,
      currency: "TND",
      rules: [],
      slotDurationMinutes: serverDuration,
      revision: serverRevision.repeat(64),
    });
  }) as typeof fetch;

  const { render, fireEvent, waitFor, cleanup, within } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchResourcePricingEditor } =
    await import("../packages/frontend/src/pitch/PitchResourcePricingEditor.tsx");
  const transport = { baseUrl: "http://localhost" };
  function Screen({ parentDuration = 90 }: { parentDuration?: number }) {
    return React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(PitchResourcePricingEditor, {
        placeId: "place-1",
        resourceId: "field-1",
        name: "North field",
        slotDurationMinutes: parentDuration,
        readOnly: false,
        onSaved: async () => {
          operations.push("complete");
        },
      }),
    );
  }

  try {
    const view = render(React.createElement(Screen, {}));
    const duration = within(await view.findByRole("group", { name: "Slot duration" }));
    assert.ok(view.getByText("80 TND"), "one-rate estimate follows server quote rounding");
    const decrease = duration.getByRole("button", { name: "Decrease slot duration by 30 minutes" });
    const increase = duration.getByRole("button", { name: "Increase slot duration by 30 minutes" });
    fireEvent.click(duration.getByRole("button", { name: "60 min" }));
    assert.equal(decrease.hasAttribute("disabled"), true);
    for (let step = 60; step < 1440; step += 30) fireEvent.click(increase);
    assert.ok(duration.getByText("1440 min"));
    assert.equal(increase.hasAttribute("disabled"), true);
    fireEvent.click(duration.getByRole("button", { name: "120 min" }));
    fireEvent.click(increase);
    assert.ok(duration.getByText("150 min"));
    assert.ok(view.getByText("133.333 TND"));
    assert.deepEqual(operations, []);

    const hourly = view.getByLabelText("Standard hourly rate") as HTMLInputElement;
    fireEvent.change(hourly, { target: { value: "" } });
    fireEvent.click(view.getByRole("button", { name: "Save rates" }));
    assert.match(
      (await view.findByRole("alert")).textContent ?? "",
      /enter a standard hourly rate/i,
    );
    assert.deepEqual(operations, [], "invalid pricing must not start a duration write");

    fireEvent.change(hourly, { target: { value: "40" } });
    fireEvent.click(view.getByRole("button", { name: "Save rates" }));
    await waitFor(() =>
      assert.match(view.getByRole("alert").textContent ?? "", /rate write rejected/i),
    );
    assert.deepEqual(operations, ["rates:150"]);
    assert.equal(hourly.value, "40", "retain unsuccessful price draft");
    assert.ok(view.getByText("100 TND"));

    rejectRates = "stale";
    serverDuration = 120;
    serverRate = 55000;
    serverRevision = "b";
    fireEvent.click(view.getByRole("button", { name: "Save rates" }));
    const review = await view.findByRole("button", { name: "Review current saved rates" });
    assert.ok((view.getByRole("button", { name: "Save rates" }) as HTMLButtonElement).disabled);
    fireEvent.click(review);
    await view.findByText("120 minutes · 55 TND / hour");
    assert.equal(hourly.value, "40");
    assert.ok(duration.getByText("150 min"));
    assert.deepEqual(operations, ["rates:150", "rates:150"], "review must not submit the draft");
    rejectRates = null;
    fireEvent.click(view.getByRole("button", { name: "Save rates" }));
    await waitFor(() =>
      assert.deepEqual(operations, ["rates:150", "rates:150", "rates:150", "complete"]),
    );
    assert.ok(await view.findByText("Field pricing saved."));
    assert.deepEqual(requests, [
      {
        baseRateMinor: 40000,
        currency: "TND",
        rules: [],
        expectedRevision: "a".repeat(64),
        slotDurationMinutes: 150,
      },
      {
        baseRateMinor: 40000,
        currency: "TND",
        rules: [],
        expectedRevision: "a".repeat(64),
        slotDurationMinutes: 150,
      },
      {
        baseRateMinor: 40000,
        currency: "TND",
        rules: [],
        expectedRevision: "b".repeat(64),
        slotDurationMinutes: 150,
      },
    ]);
    assert.equal(serverDuration, 150);
    assert.equal(serverRate, 40000);
    assert.equal(hourly.value, "40");
    assert.ok(duration.getByText("150 min"));
    view.unmount();

    for (const [parentDuration, savedDuration] of [
      [90, 120],
      [120, 90],
    ]) {
      serverDuration = savedDuration;
      serverRate = 55000;
      serverRevision = "b";
      const scenario = render(React.createElement(Screen, { parentDuration }));
      const choices = within(await scenario.findByRole("group", { name: "Slot duration" }));
      const selected = choices.getByRole("button", { name: `${parentDuration} min` });
      const savedPreset = choices.getByRole("button", { name: `${savedDuration} min` });
      assert.equal(savedPreset.getAttribute("aria-pressed"), "true");
      fireEvent.click(selected);
      assert.equal(
        selected.getAttribute("aria-pressed"),
        "true",
        "a stale parent value remains selectable",
      );
      fireEvent.click(savedPreset);
      assert.equal(savedPreset.getAttribute("aria-pressed"), "true");
      const rate = scenario.getByLabelText("Standard hourly rate") as HTMLInputElement;
      fireEvent.change(rate, { target: { value: "60" } });
      fireEvent.click(scenario.getByRole("button", { name: "Save rates" }));
      await scenario.findByText("Field pricing saved.");
      assert.deepEqual(
        requests.at(-1),
        {
          baseRateMinor: 60000,
          currency: "TND",
          rules: [],
          expectedRevision: "b".repeat(64),
        },
        "returning to the authoritative duration omits the duration write",
      );
      assert.equal(serverDuration, savedDuration);
      fireEvent.click(selected);
      fireEvent.click(scenario.getByRole("button", { name: "Save rates" }));
      await scenario.findByText("Field pricing saved.");
      assert.deepEqual(requests.at(-1), {
        baseRateMinor: 60000,
        currency: "TND",
        rules: [],
        expectedRevision: "c".repeat(64),
        slotDurationMinutes: parentDuration,
      });
      assert.equal(serverDuration, parentDuration);
      assert.equal(
        selected.getAttribute("aria-pressed"),
        "true",
        "the save response establishes the new baseline",
      );
      scenario.unmount();
    }
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
