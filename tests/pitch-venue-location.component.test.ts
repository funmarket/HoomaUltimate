import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type * as TestingLibrary from "@testing-library/react";

type Call = { path: string; method: string; body: unknown };

const place = {
  id: "place-1",
  name: "Demo Pitch",
  address: "1 Rue Habib",
  city: "Tunis",
  houma: "Lac",
  latitude: null,
  longitude: null,
  countryCode: null,
  timezone: null,
  images: [],
  imageUrl: null,
};

async function withEditor(
  respond: (call: Call) => unknown,
  run: (ctx: {
    testing: typeof TestingLibrary;
    view: ReturnType<typeof TestingLibrary.render>;
    calls: Call[];
    saved: () => number;
    show: (nextPlace: Partial<typeof place>) => void;
    open: () => void;
  }) => Promise<void>,
  options: { readonly deviceZone?: string; readonly place?: Partial<typeof place> } = {},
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
    "FormData",
  ];
  const previous = new Map(
    keys.map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const originalFetch = globalThis.fetch;
  const originalResolved = Intl.DateTimeFormat.prototype.resolvedOptions;
  const previousReact = Object.getOwnPropertyDescriptor(globalThis, "React");
  const calls: Call[] = [];
  for (const key of keys) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      writable: true,
      value: (dom.window as unknown as Record<string, unknown>)[key],
    });
  }
  // Deterministic device zone: an unset venue is auto-filled only from a real, non-UTC device zone.
  Intl.DateTimeFormat.prototype.resolvedOptions = function () {
    return { ...originalResolved.call(this), timeZone: options.deviceZone ?? "UTC" };
  };
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = {
      path: new URL(String(input)).pathname,
      method: init?.method ?? "GET",
      body: typeof init?.body === "string" ? JSON.parse(init.body) : null,
    };
    calls.push(call);
    return new Response(JSON.stringify(await respond(call)), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", {
      value: React,
      configurable: true,
      writable: true,
    });
    const testing = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PitchVenueLocationEditor } =
      await import("../packages/frontend/src/pitch/PitchVenueLocationEditor.tsx");
    let savedCount = 0;
    const tree = (current: Partial<typeof place>) => {
      const props = {
        place: { ...place, ...current } as never,
        canConfigureTimezone: true,
        onSaved: () => {
          savedCount += 1;
        },
      };
      return React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchVenueLocationEditor, props),
      );
    };
    const view = testing.render(tree(options.place ?? {}));
    const show = (next: Partial<typeof place>) => view.rerender(tree(next));
    await run({ testing, view, calls, saved: () => savedCount, show });
  } finally {
    const { cleanup } = await import("@testing-library/react");
    cleanup();
    Intl.DateTimeFormat.prototype.resolvedOptions = originalResolved;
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

test("opening the editor does not infer geography or overwrite a stored zone", async () => {
  await withEditor(
    () => ({}),
    async ({ view, calls }) => {
      assert.ok(view.getByRole("combobox", { name: "Country" }));
      assert.equal(view.queryByLabelText(/Venue time zone/), null);
      assert.deepEqual(calls, []);
    },
    { deviceZone: "Africa/Tunis", place: { countryCode: "FR", timezone: "Europe/Paris" } },
  );
});

test("an owner sets an unset zone explicitly against the saved country", async () => {
  await withEditor(
    () => ({ countryCode: "TN", timezone: "Africa/Tunis" }),
    async ({ testing, view, calls, saved }) => {
      assert.deepEqual(calls, []);
      testing.fireEvent.change(view.getByLabelText(/Venue time zone/), {
        target: { value: "Africa/Tunis" },
      });
      testing.fireEvent.click(view.getByRole("button", { name: "Save venue time zone" }));
      await testing.waitFor(() => assert.equal(saved(), 1));
      assert.deepEqual(calls[0], {
        path: "/api/v1/places/place-1/venue-location",
        method: "PATCH",
        body: { countryCode: "TN", timezone: "Africa/Tunis", onlyIfTimezoneUnset: true },
      });
    },
    { place: { countryCode: "TN" } },
  );
});

test("the venue map location saves through the Pitch listing route and reads back the stored values", async () => {
  await withEditor(
    (call) =>
      call.path.endsWith("/pitch-listing")
        ? {
            ...place,
            images: [],
            imageUrl: null,
            ...(call.body as object),
            latitude: 36.8065,
            longitude: 10.1815,
          }
        : {},
    async ({ testing, view, calls }) => {
      testing.fireEvent.change(view.getByRole("combobox", { name: "Country" }), {
        target: { value: "TN" },
      });
      testing.fireEvent.change(view.getByLabelText(/^Address/), {
        target: { value: "12 Avenue Bourguiba" },
      });
      testing.fireEvent.change(view.getByLabelText(/Latitude/), {
        target: { value: "36.80650001" },
      });
      testing.fireEvent.change(view.getByLabelText(/Longitude/), {
        target: { value: "10.18150001" },
      });
      testing.fireEvent.click(view.getByRole("button", { name: "Save map location" }));
      await testing.waitFor(() => assert.ok(view.getByText("Venue map location saved.")));
      assert.deepEqual(calls, [
        {
          path: "/api/v1/places/place-1/pitch-listing",
          method: "PATCH",
          body: {
            address: "12 Avenue Bourguiba",
            city: "Tunis",
            countryCode: "TN",
            houma: "Lac",
            latitude: 36.80650001,
            longitude: 10.18150001,
          },
        },
      ]);
      // The form shows the server's stored point, not what was typed.
      assert.equal((view.getByLabelText(/Latitude/) as HTMLInputElement).value, "36.8065");
      assert.equal((view.getByLabelText(/Longitude/) as HTMLInputElement).value, "10.1815");
    },
  );
});

test("half a map point is rejected before anything is sent", async () => {
  await withEditor(
    () => ({}),
    async ({ testing, view, calls }) => {
      testing.fireEvent.change(view.getByLabelText(/Latitude/), { target: { value: "36.8" } });
      testing.fireEvent.click(view.getByRole("button", { name: "Save map location" }));
      await testing.waitFor(() =>
        assert.ok(view.getByText("Enter a valid latitude and longitude together, or clear both.")),
      );
      assert.deepEqual(calls, []);
    },
  );
});

test("a late timezone readback does not refresh a different venue", async () => {
  let release: (value: unknown) => void = () => undefined;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await withEditor(
    () => pending,
    async ({ testing, view, calls, saved, show }) => {
      testing.fireEvent.change(view.getByLabelText(/Venue time zone/), {
        target: { value: "Africa/Tunis" },
      });
      testing.fireEvent.click(view.getByRole("button", { name: "Save venue time zone" }));
      await testing.waitFor(() => assert.equal(calls.length, 1));
      show({ id: "place-2", countryCode: "FR", timezone: "Europe/Paris" });
      await testing.act(async () => release({ countryCode: "TN", timezone: "Africa/Tunis" }));
      assert.equal(saved(), 0);
      assert.equal(calls.length, 1);
    },
    { place: { countryCode: "TN" } },
  );
});
