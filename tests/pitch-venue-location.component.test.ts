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
    return new Response(JSON.stringify(respond(call)), {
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
    const view = testing.render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchVenueLocationEditor, {
          place: { ...place, ...options.place } as never,
          onSaved: () => undefined,
        }),
      ),
    );
    await run({ testing, view, calls });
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

test("Pitch management saves venue country and time zone through the Places-owned API", async () => {
  await withEditor(
    () => ({ countryCode: "TN", timezone: "Africa/Tunis" }),
    async ({ testing, view, calls }) => {
      testing.fireEvent.change(view.getByLabelText(/Country code/), { target: { value: "tn" } });
      testing.fireEvent.change(view.getByLabelText(/IANA time zone/), {
        target: { value: "Africa/Tunis" },
      });
      testing.fireEvent.click(view.getByRole("button", { name: "Save venue location" }));
      await testing.waitFor(() => assert.equal(calls.length, 1));
      await testing.waitFor(() => assert.ok(view.getByText("Venue time zone saved.")));
      assert.deepEqual(calls, [
        {
          path: "/api/v1/places/place-1/venue-location",
          method: "PATCH",
          body: { countryCode: "TN", timezone: "Africa/Tunis" },
        },
      ]);
    },
  );
});

test("a venue without a time zone is filled from the device once, automatically", async () => {
  await withEditor(
    (call) =>
      call.method === "GET" ? { ...place } : { countryCode: "TN", timezone: "Africa/Tunis" },
    async ({ testing, view, calls }) => {
      await testing.waitFor(() => assert.equal(calls.length, 2));
      assert.deepEqual(calls, [
        { path: "/api/public/v1/places/place-1", method: "GET", body: null },
        {
          path: "/api/v1/places/place-1/venue-location",
          method: "PATCH",
          body: { countryCode: "TN", timezone: "Africa/Tunis" },
        },
      ]);
      await testing.waitFor(() =>
        assert.ok(view.getByText(/Time zone set to Africa\/Tunis from this device/)),
      );
      // Manual selection is not required: no fields, only the unobtrusive Change control.
      assert.equal(view.queryByLabelText(/IANA time zone/), null);
      assert.ok(view.getByRole("button", { name: "Change" }));
    },
    { deviceZone: "Africa/Tunis" },
  );
});

test("a saved venue time zone is never overwritten by the device; the device is only a suggestion", async () => {
  await withEditor(
    () => ({ countryCode: "FR", timezone: "Europe/Paris" }),
    async ({ testing, view, calls }) => {
      assert.ok(view.getByText("Europe/Paris"));
      assert.equal(view.queryByLabelText(/IANA time zone/), null);
      testing.fireEvent.click(view.getByRole("button", { name: "Change" }));
      const input = view.getByLabelText(/IANA time zone/) as HTMLInputElement;
      assert.equal(input.value, "Europe/Paris");
      testing.fireEvent.click(view.getByRole("button", { name: "Use Africa/Tunis" }));
      assert.equal(input.value, "Africa/Tunis");
      // Editable, and nothing was sent until the owner saves the correction.
      testing.fireEvent.change(input, { target: { value: "Europe/Paris" } });
      assert.deepEqual(calls, []);
    },
    {
      deviceZone: "Africa/Tunis",
      place: { countryCode: "FR", timezone: "Europe/Paris" },
    },
  );
});

test("when the country cannot be derived from the device, nothing is auto-saved and the owner confirms it", async () => {
  await withEditor(
    () => ({}),
    async ({ view, calls }) => {
      assert.ok(view.getByLabelText(/IANA time zone/));
      assert.deepEqual(calls, []);
    },
    { deviceZone: "Asia/Kolkata" },
  );
});

test("an unrecognised time zone cannot be saved", async () => {
  await withEditor(
    () => ({}),
    async ({ testing, view, calls }) => {
      testing.fireEvent.change(view.getByLabelText(/IANA time zone/), {
        target: { value: "Mars/Olympus" },
      });
      assert.ok(view.getByText("This is not a recognised IANA time zone."));
      assert.equal(
        view.getByRole("button", { name: "Save venue location" }).hasAttribute("disabled"),
        true,
      );
      assert.deepEqual(calls, []);
    },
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

test("a genuine UTC device zone may be suggested but is never saved automatically", async () => {
  await withEditor(
    () => ({}),
    async ({ view, calls }) => {
      // UTC has no single country, so nothing is written; the owner sees the editable suggestion.
      assert.ok(view.getByRole("button", { name: "Use UTC" }));
      assert.deepEqual(calls, []);
    },
    { deviceZone: "UTC" },
  );
});

test("a partly configured venue is never auto-filled or overwritten", async () => {
  for (const partial of [
    { countryCode: null, timezone: "Europe/Paris" },
    { countryCode: "FR", timezone: null },
  ]) {
    await withEditor(
      () => ({}),
      async ({ view, calls }) => {
        // The stored value is shown for the owner to complete deliberately; nothing is sent.
        assert.ok(view.getByLabelText(/IANA time zone/));
        assert.deepEqual(calls, []);
      },
      { deviceZone: "Africa/Tunis", place: partial },
    );
  }
});

test("a venue configured elsewhere since this page loaded is not overwritten by detection", async () => {
  await withEditor(
    (call) =>
      call.method === "GET"
        ? { ...place, countryCode: "FR", timezone: "Europe/Paris" }
        : { countryCode: "TN", timezone: "Africa/Tunis" },
    async ({ testing, view, calls }) => {
      await testing.waitFor(() => assert.ok(view.getByText("Europe/Paris")));
      assert.deepEqual(
        calls.map((call) => call.method),
        ["GET"],
      );
    },
    { deviceZone: "Africa/Tunis" },
  );
});

test("an alias time zone is accepted even when the runtime list names only the canonical zone", async () => {
  await withEditor(
    () => ({}),
    async ({ testing, view }) => {
      testing.fireEvent.change(view.getByLabelText(/IANA time zone/), {
        target: { value: "Asia/Calcutta" },
      });
      assert.equal(view.queryByText("This is not a recognised IANA time zone."), null);
    },
  );
});
