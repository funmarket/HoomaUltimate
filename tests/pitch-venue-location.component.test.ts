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
    const tree = (current: Partial<typeof place>) =>
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(PitchVenueLocationEditor, {
          place: { ...place, ...current } as never,
          onSaved: () => {
            savedCount += 1;
          },
        }),
      );
    const view = testing.render(tree(options.place ?? {}));
    const show = (next: Partial<typeof place>) => view.rerender(tree(next));
    // The correction control is collapsed; this opens it the way an owner would.
    const open = () =>
      testing.fireEvent.click(view.getByRole("button", { name: /Advanced: venue time zone/ }));
    await run({ testing, view, calls, saved: () => savedCount, show, open });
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

test("the advanced correction saves a venue country and time zone through the Places-owned API", async () => {
  await withEditor(
    () => ({ countryCode: "TN", timezone: "Africa/Tunis" }),
    async ({ testing, view, calls, open }) => {
      open();
      testing.fireEvent.change(view.getByLabelText(/Country code/), { target: { value: "tn" } });
      testing.fireEvent.change(view.getByLabelText(/IANA time zone/), {
        target: { value: "Africa/Tunis" },
      });
      testing.fireEvent.click(view.getByRole("button", { name: "Save" }));
      await testing.waitFor(() => assert.ok(view.getByText("Saved.")));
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

test("an unset venue is initialized silently from the device: one atomic write, nothing announced", async () => {
  await withEditor(
    () => ({ countryCode: "TN", timezone: "Africa/Tunis" }),
    async ({ testing, view, calls }) => {
      await testing.waitFor(() => assert.equal(calls.length, 1));
      assert.deepEqual(calls[0], {
        path: "/api/v1/places/place-1/venue-location",
        method: "PATCH",
        body: { countryCode: "TN", timezone: "Africa/Tunis", onlyIfUnset: true },
      });
      // Internal infrastructure: no notice, and the only technical control is collapsed.
      assert.equal(view.queryByText(/from this device/), null);
      assert.equal(view.queryByRole("status"), null);
      assert.equal(view.queryByLabelText(/IANA time zone/), null);
    },
    { deviceZone: "Africa/Tunis" },
  );
});

test("a saved venue time zone is never overwritten by the device", async () => {
  await withEditor(
    () => ({}),
    async ({ view, calls, open }) => {
      open();
      assert.equal(
        (view.getByLabelText(/IANA time zone/) as HTMLInputElement).value,
        "Europe/Paris",
      );
      assert.deepEqual(calls, []);
    },
    { deviceZone: "Africa/Tunis", place: { countryCode: "FR", timezone: "Europe/Paris" } },
  );
});

test("an unreliable, ambiguous or UTC device leaves the venue unset without any prompt or request", async () => {
  for (const deviceZone of ["Asia/Kolkata", "UTC"]) {
    await withEditor(
      () => ({}),
      async ({ view, calls }) => {
        assert.deepEqual(calls, []);
        assert.equal(view.queryByRole("alert"), null);
        assert.equal(view.queryByLabelText(/IANA time zone/), null);
      },
      { deviceZone },
    );
  }
});

test("a failed background initialization is silent and blocks nothing", async () => {
  await withEditor(
    () => {
      throw new Error("offline");
    },
    async ({ testing, view, calls }) => {
      await testing.waitFor(() => assert.equal(calls.length, 1));
      assert.equal(view.queryByRole("alert"), null);
      assert.ok(view.getByRole("button", { name: "Save map location" }));
    },
    { deviceZone: "Africa/Tunis" },
  );
});

test("a partly configured venue is never auto-filled or overwritten", async () => {
  for (const partial of [
    { countryCode: null, timezone: "Europe/Paris" },
    { countryCode: "FR", timezone: null },
  ]) {
    await withEditor(
      () => ({}),
      async ({ calls }) => {
        assert.deepEqual(calls, []);
      },
      { deviceZone: "Africa/Tunis", place: partial },
    );
  }
});

test("a venue configured elsewhere since this page loaded keeps the stored zone", async () => {
  await withEditor(
    // The server keeps what another session saved and returns it.
    () => ({ countryCode: "FR", timezone: "Europe/Paris" }),
    async ({ testing, view, calls, open, saved }) => {
      await testing.waitFor(() => assert.equal(saved(), 1));
      open();
      assert.equal(
        (view.getByLabelText(/IANA time zone/) as HTMLInputElement).value,
        "Europe/Paris",
      );
      assert.equal((calls[0]?.body as { onlyIfUnset?: boolean }).onlyIfUnset, true);
    },
    { deviceZone: "Africa/Tunis" },
  );
});

test("an unrecognised time zone cannot be saved, and an alias is accepted", async () => {
  await withEditor(
    () => ({}),
    async ({ testing, view, calls, open }) => {
      open();
      const input = view.getByLabelText(/IANA time zone/);
      testing.fireEvent.change(input, { target: { value: "Mars/Olympus" } });
      assert.ok(view.getByText("This is not a recognised IANA time zone."));
      assert.equal(view.getByRole("button", { name: "Save" }).hasAttribute("disabled"), true);
      testing.fireEvent.change(input, { target: { value: "Asia/Calcutta" } });
      assert.equal(view.queryByText("This is not a recognised IANA time zone."), null);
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

test("the advanced control is a 48px canonical outline control, collapsed by default", async () => {
  await withEditor(
    () => ({}),
    async ({ view }) => {
      const toggle = view.getByRole("button", { name: /Advanced: venue time zone/ });
      assert.equal(toggle.getAttribute("aria-expanded"), "false");
      assert.match(toggle.className, /hooma-outline-control/);
      assert.equal(view.queryByLabelText(/IANA time zone/), null);
      assert.equal(toggle.id, "pitch-venue-location-title");
    },
  );
});

test("the parent is refreshed with the server's zone when initialization changes what it showed", async () => {
  await withEditor(
    () => ({ countryCode: "TN", timezone: "Africa/Tunis" }),
    async ({ testing, saved }) => {
      await testing.waitFor(() => assert.equal(saved(), 1));
    },
    { deviceZone: "Africa/Tunis" },
  );
  // Nothing to refresh when the parent already shows exactly what the server holds.
  await withEditor(
    () => ({ countryCode: "FR", timezone: "Europe/Paris" }),
    async ({ saved, calls }) => {
      assert.deepEqual(calls, []);
      assert.equal(saved(), 0);
    },
    { deviceZone: "Africa/Tunis", place: { countryCode: "FR", timezone: "Europe/Paris" } },
  );
});

test("switching venues or leaving during a pending initialization never applies it to the wrong venue", async () => {
  let release: (value: unknown) => void = () => undefined;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await withEditor(
    (call) => (call.method === "PATCH" ? pending : {}),
    async ({ testing, view, calls, saved, show, open }) => {
      await testing.waitFor(() => assert.equal(calls.length, 1));
      assert.equal(calls[0]?.path, "/api/v1/places/place-1/venue-location");
      // Owner moves to another venue while the first write is in flight.
      show({ id: "place-2", countryCode: "FR", timezone: "Europe/Paris" });
      open();
      assert.equal(
        (view.getByLabelText(/IANA time zone/) as HTMLInputElement).value,
        "Europe/Paris",
      );
      release({ countryCode: "TN", timezone: "Africa/Tunis" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      // The late response for place-1 changed neither place-2's form nor its parent.
      assert.equal(
        (view.getByLabelText(/IANA time zone/) as HTMLInputElement).value,
        "Europe/Paris",
      );
      assert.equal(saved(), 0);
      // The new venue is stored, so it triggered no initialization of its own.
      assert.equal(calls.length, 1);
    },
    { deviceZone: "Africa/Tunis" },
  );
});

test("a response arriving after the editor is closed is ignored", async () => {
  let release: (value: unknown) => void = () => undefined;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  await withEditor(
    (call) => (call.method === "PATCH" ? pending : {}),
    async ({ testing, view, calls, saved }) => {
      await testing.waitFor(() => assert.equal(calls.length, 1));
      view.unmount();
      release({ countryCode: "TN", timezone: "Africa/Tunis" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      assert.equal(saved(), 0);
    },
    { deviceZone: "Africa/Tunis" },
  );
});
