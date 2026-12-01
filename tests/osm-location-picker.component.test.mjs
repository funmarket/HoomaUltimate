import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

const maps = [],
  markers = [];
let constructorFails = false;
class MapFake {
  handlers = {};
  removed = false;
  center = { lng: 0, lat: 0 };
  constructor() {
    if (constructorFails) throw new Error("WebGL unavailable");
    maps.push(this);
  }
  addControl() {}
  on(event, callback) {
    this.handlers[event] = callback;
  }
  getCenter() {
    return this.center;
  }
  flyTo() {}
  remove() {
    this.removed = true;
  }
}
class MarkerFake {
  handlers = {};
  constructor() {
    markers.push(this);
  }
  setLngLat(value) {
    this.position = { lng: value[0], lat: value[1] };
    return this;
  }
  getLngLat() {
    return this.position;
  }
  addTo() {
    return this;
  }
  on(event, callback) {
    this.handlers[event] = callback;
  }
}
globalThis.__pickerHarness = { Map: MapFake, Marker: MarkerFake };
registerHooks({
  resolve(specifier, context, next) {
    let source;
    if (specifier === "maplibre-gl")
      source =
        "export const Map=globalThis.__pickerHarness.Map, Marker=globalThis.__pickerHarness.Marker; export class NavigationControl{}; export function setWorkerUrl(){}";
    else if (specifier.includes("?worker&url")) source = "export default '/worker.js'";
    else if (specifier.endsWith(".css")) source = "export default {}";
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
});

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
for (const name of ["window", "document", "navigator", "HTMLElement", "Node", "Event"])
  Object.defineProperty(globalThis, name, {
    value: name === "window" ? dom.window : dom.window[name],
    configurable: true,
  });
const React = await import("react");
globalThis.React = React;
const { render, fireEvent, cleanup, act, waitFor } = await import("@testing-library/react");
const { OsmLocationPicker } = await import("../packages/frontend/src/maps/OsmLocationPicker.tsx");
const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
const { RideDestinationFields } =
  await import("../packages/frontend/src/rides/RideDestinationFields.tsx");
const { RideRequestDetailPage } =
  await import("../packages/frontend/src/rides/RideRequestDetailPage.tsx");

test("picker stages click/drag/center selections and only commits labeled locations on Confirm", async () => {
  const confirmed = [],
    cancelled = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: async () => [],
      reverseLocation: async (latitude, longitude) => ({
        label: `Point ${latitude}, ${longitude}`,
        latitude,
        longitude,
      }),
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel: () => cancelled.push(true),
    }),
  );
  try {
    assert.equal(view.getByText("Confirm location").disabled, true);
    const map = maps.at(-1);
    act(() => map.handlers.click({ lngLat: { lng: 540, lat: 90 } }));
    assert.equal(confirmed.length, 0);
    assert.deepEqual(markers.at(-1).position, { lng: -180, lat: 90 });
    act(() => {
      markers.at(-1).position = { lng: 181, lat: -90 };
      markers.at(-1).handlers.dragend();
    });
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), {
      latitude: -90,
      longitude: -179,
      label: "Point -90, -179",
    });
    map.center = { lng: 0, lat: 0 };
    fireEvent.click(view.getByText("Select map center"));
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 0, longitude: 0, label: "Point 0, 0" });
    fireEvent.click(view.getByText("Cancel"));
    assert.equal(cancelled.length, 1);
  } finally {
    cleanup();
  }
  assert.equal(maps.at(-1).removed, true);
});

test("search selection clears obsolete reverse lookup state and stale reverse results cannot replace it", async () => {
  let resolveReverse;
  const confirmed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: async () => [{ label: "New candidate", latitude: 41, longitude: 12 }],
      reverseLocation: () =>
        new Promise((resolve) => {
          resolveReverse = resolve;
        }),
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    fireEvent.change(view.getByLabelText("Address or place"), {
      target: { value: "New candidate" },
    });
    fireEvent.click(view.getByText("Search"));
    fireEvent.click(await view.findByText("New candidate"));
    assert.equal(view.getByText("Confirm location").disabled, false);
    await act(async () => resolveReverse({ label: "Old point", latitude: 36, longitude: 10 }));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed, [{ latitude: 41, longitude: 12, label: "New candidate" }]);
  } finally {
    cleanup();
  }
});

test("editing a newer search query prevents delayed candidates from the earlier query", async () => {
  let resolveFirst;
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: (query) =>
        query === "First"
          ? new Promise((resolve) => (resolveFirst = resolve))
          : Promise.resolve([]),
      reverseLocation: async () => null,
      onConfirm() {},
      onCancel() {},
    }),
  );
  try {
    const input = view.getByLabelText("Address or place");
    fireEvent.change(input, { target: { value: "First" } });
    fireEvent.click(view.getByText("Search"));
    fireEvent.change(input, { target: { value: "Second" } });
    await act(async () =>
      resolveFirst([{ label: "Stale First result", latitude: 36, longitude: 10 }]),
    );
    assert.equal(view.queryByText("Stale First result"), null);
  } finally {
    cleanup();
  }
});

test("picker search does not nest forms or submit its containing Ride form", async () => {
  let parentSubmits = 0;
  const searches = [];
  const view = render(
    React.createElement(
      "form",
      {
        onSubmit: (event) => {
          event.preventDefault();
          parentSubmits++;
        },
      },
      React.createElement(OsmLocationPicker, {
        initial: null,
        searchLocations: async (query) => {
          searches.push(query);
          return [{ label: query, latitude: 41, longitude: 12 }];
        },
        reverseLocation: async () => null,
        onConfirm() {},
        onCancel() {},
      }),
    ),
  );
  try {
    assert.equal(view.container.querySelectorAll("form").length, 1);
    fireEvent.change(view.getByLabelText("Address or place"), {
      target: { value: "Search result" },
    });
    fireEvent.click(view.getByText("Search"));
    await view.findByText("Search result");
    assert.equal(parentSubmits, 0);
    fireEvent.change(view.getByLabelText("Address or place"), {
      target: { value: "Enter result" },
    });
    fireEvent.keyDown(view.getByLabelText("Address or place"), { key: "Enter", code: "Enter" });
    await view.findByText("Enter result");
    assert.deepEqual(searches, ["Search result", "Enter result"]);
    assert.equal(parentSubmits, 0);
  } finally {
    cleanup();
  }
});

test("Request owner data and controls load independently of successful public detail", async () => {
  const previousFetch = globalThis.fetch;
  const publicRequest = {
    id: "request-1",
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Tunis" },
    pickupAreaLabel: "Central Tunis",
    desiredDepartureAt: "2026-12-02T12:00:00.000Z",
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: "2026-12-03T12:00:00.000Z",
    createdAt: "2026-12-01T12:00:00.000Z",
    updatedAt: "2026-12-01T12:00:00.000Z",
  };
  const ownerRequest = {
    ...publicRequest,
    requesterUserId: "owner-1",
    audience: { scope: "GLOBAL" },
    pickupLocation: { label: "Private address", latitude: 36, longitude: 10 },
  };
  const requestedUrls = [];
  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    const body = url.includes("/manage") ? ownerRequest : publicRequest;
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  };
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideRequestDetailPage, { requestId: "request-1" }),
    ),
  );
  try {
    await view.findByText("Private pickup: Private address");
    assert.ok(requestedUrls.some((url) => url.endsWith("/api/v1/rides/requests/request-1/manage")));
    assert.ok(view.getByText("Edit request"));
    assert.ok(view.getByText("Mark matched"));
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});

test("picker preserves 0,0 and stale GPS cannot overwrite a newer manual choice", async () => {
  let success, failure;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (s, f) => {
        success = s;
        failure = f;
      },
    },
  });
  const confirmed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 0, longitude: 0 },
      searchLocations: async () => [],
      reverseLocation: async (latitude, longitude) => ({
        label: `Point ${latitude}, ${longitude}`,
        latitude,
        longitude,
      }),
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 0, longitude: 0, label: "Point 0, 0" });
    fireEvent.click(view.getByText("Use current location"));
    act(() => maps.at(-1).handlers.click({ lngLat: { lat: 36, lng: 10 } }));
    act(() => success({ coords: { latitude: 50, longitude: 20 } }));
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 36, longitude: 10, label: "Point 36, 10" });
    fireEvent.click(view.getByText("Use current location"));
    act(() => failure({ code: 1 }));
    assert.match(view.getByRole("alert").textContent, /Unable to read/);
    fireEvent.click(view.getByText("Use current location"));
    act(() => success({ coords: { latitude: 35, longitude: 9 } }));
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 35, longitude: 9, label: "Point 35, 9" });
    fireEvent.click(view.getByText("Use current location"));
    view.unmount();
    act(() => success({ coords: { latitude: 40, longitude: 12 } }));
    assert.equal(confirmed.length, 0);
  } finally {
    cleanup();
  }
});

test("picker remains cancellable without GPS or a working map", () => {
  Object.defineProperty(navigator, "geolocation", { configurable: true, value: undefined });
  let cancelled = 0;
  const props = {
    initial: null,
    onConfirm() {
      assert.fail("must not confirm");
    },
    onCancel() {
      cancelled++;
    },
  };
  let view = render(React.createElement(OsmLocationPicker, props));
  fireEvent.click(view.getByText("Use current location"));
  assert.match(view.getByRole("alert").textContent, /not available/);
  act(() => maps.at(-1).handlers.error());
  assert.match(view.getByRole("alert").textContent, /could not load/);
  cleanup();
  constructorFails = true;
  try {
    view = render(React.createElement(OsmLocationPicker, props));
    assert.match(view.getByRole("alert").textContent, /Map unavailable/);
    fireEvent.click(view.getByText("Use current location"));
    assert.match(view.getByRole("alert").textContent, /Map unavailable/);
    fireEvent.click(view.getByText("Cancel"));
    assert.equal(cancelled, 1);
  } finally {
    constructorFails = false;
    cleanup();
  }
});

test("Ride composition stages/cancels a point and closes picker on destination type change", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input) =>
    new Response(
      JSON.stringify(
        String(input).includes("locations/reverse")
          ? { label: "Selected address", latitude: 36, longitude: 10 }
          : [],
      ),
      {
        headers: { "content-type": "application/json" },
      },
    );
  let destination;
  function Form() {
    const [state, setState] = React.useState({
      type: "CUSTOM",
      eventId: "",
      placeId: "",
      customDestinationLabel: "Venue",
      customDestinationLocation: { latitude: 0, longitude: 0 },
    });
    destination = state;
    return React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideDestinationFields, {
        context: "MATCHDAY",
        destination: state,
        onChange: setState,
      }),
    );
  }
  const view = render(React.createElement(Form));
  try {
    fireEvent.click(view.getByText("Choose on map"));
    await waitFor(() => assert.ok(view.getByText("Cancel")));
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    assert.deepEqual(destination.customDestinationLocation, { latitude: 0, longitude: 0 });
    fireEvent.click(view.getByText("Cancel"));
    assert.deepEqual(destination.customDestinationLocation, { latitude: 0, longitude: 0 });
    fireEvent.click(view.getByText("Choose on map"));
    await waitFor(() => assert.ok(view.getByText("Confirm location")));
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(destination.customDestinationLocation, { latitude: 36, longitude: 10 });
    fireEvent.click(view.getByText("Choose on map"));
    await waitFor(() => assert.ok(view.getByText("Cancel")));
    fireEvent.change(view.getByLabelText("Destination type"), { target: { value: "PLACE" } });
    assert.equal(destination.customDestinationLocation, undefined);
    assert.equal(maps.at(-1).removed, true);
    fireEvent.change(view.getByLabelText("Destination type"), { target: { value: "CUSTOM" } });
    assert.equal(view.queryByText("Cancel"), null);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});
