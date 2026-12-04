import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";

test("pricing presets, legal increments and preview retain drafts after a partial save", async () => {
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

  let rejectRates = true;
  const operations: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    if (!String(input).endsWith("/pitch/place-1/resources/field-1/rates")) {
      return Response.json({});
    }
    if (init?.method === "PUT") {
      operations.push("rates");
      if (rejectRates) {
        return Response.json({ error: { message: "Rate write rejected" } }, { status: 409 });
      }
      return Response.json(JSON.parse(String(init.body)));
    }
    return Response.json({ baseRateMinor: 53333, currency: "TND", rules: [] });
  }) as typeof fetch;

  const { render, fireEvent, waitFor, cleanup, within } = await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { PitchResourcePricingEditor } =
    await import("../packages/frontend/src/pitch/PitchResourcePricingEditor.tsx");
  const transport = { baseUrl: "http://localhost" };
  function Screen() {
    const [duration, setDuration] = React.useState(90);
    return React.createElement(
      HoomaFrontendProvider,
      { transport },
      React.createElement(PitchResourcePricingEditor, {
        placeId: "place-1",
        resourceId: "field-1",
        name: "North field",
        slotDurationMinutes: duration,
        readOnly: false,
        onSaveDuration: async (value: number) => {
          operations.push(`duration:${value}`);
          setDuration(value);
        },
        onSaved: async () => {
          operations.push("complete");
        },
      }),
    );
  }

  try {
    const view = render(React.createElement(Screen));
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
      assert.match(
        view.getByRole("alert").textContent ?? "",
        /duration saved.*pricing was not saved/i,
      ),
    );
    assert.deepEqual(operations, ["duration:150", "rates"]);
    assert.equal(hourly.value, "40", "retain unsuccessful price draft");
    assert.ok(view.getByText("100 TND"));

    rejectRates = false;
    fireEvent.click(view.getByRole("button", { name: "Save rates" }));
    await waitFor(() =>
      assert.deepEqual(operations, ["duration:150", "rates", "rates", "complete"]),
    );
    assert.ok(await view.findByText("Field pricing saved."));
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
