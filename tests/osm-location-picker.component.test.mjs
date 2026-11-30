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

test("picker stages click/drag/center selections and only commits on Confirm", () => {
  const confirmed = [],
    cancelled = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      onConfirm: (p) => confirmed.push(p),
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
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: -90, longitude: -179 });
    map.center = { lng: 0, lat: 0 };
    fireEvent.click(view.getByText("Select map center"));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 0, longitude: 0 });
    fireEvent.click(view.getByText("Cancel"));
    assert.equal(cancelled.length, 1);
  } finally {
    cleanup();
  }
  assert.equal(maps.at(-1).removed, true);
});

test("picker preserves 0,0 and stale GPS cannot overwrite a newer manual choice", () => {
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
      onConfirm: (p) => confirmed.push(p),
      onCancel() {},
    }),
  );
  try {
    assert.equal(view.getByText("Confirm location").disabled, false);
    fireEvent.click(view.getByText("Use current location"));
    act(() => maps.at(-1).handlers.click({ lngLat: { lat: 36, lng: 10 } }));
    act(() => success({ coords: { latitude: 50, longitude: 20 } }));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 36, longitude: 10 });
    fireEvent.click(view.getByText("Use current location"));
    act(() => failure({ code: 1 }));
    assert.match(view.getByRole("alert").textContent, /Unable to read/);
    fireEvent.click(view.getByText("Use current location"));
    act(() => success({ coords: { latitude: 35, longitude: 9 } }));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 35, longitude: 9 });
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
  globalThis.fetch = async () =>
    new Response(JSON.stringify({ items: [] }), {
      headers: { "content-type": "application/json" },
    });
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
