import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

const maps = [];
const markers = [];
let mapFails = false;
class MapFake {
  handlers = {};
  center = { lng: 10, lat: 36 };
  constructor() {
    if (mapFails) throw new Error("WebGL unavailable");
    maps.push(this);
  }
  addControl() {}
  on(name, callback) {
    this.handlers[name] = callback;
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
  setLngLat([lng, lat]) {
    this.position = { lng, lat };
    return this;
  }
  getLngLat() {
    return this.position;
  }
  addTo() {
    return this;
  }
  on(name, callback) {
    this.handlers[name] = callback;
  }
}
globalThis.__resilientPicker = { Map: MapFake, Marker: MarkerFake };
registerHooks({
  resolve(specifier, context, next) {
    let source;
    if (specifier === "maplibre-gl")
      source =
        "export const Map=globalThis.__resilientPicker.Map,Marker=globalThis.__resilientPicker.Marker; export class NavigationControl{}; export function setWorkerUrl(){}";
    else if (specifier.includes("?worker&url")) source = "export default '/worker.js'";
    else if (specifier.endsWith(".css")) source = "export default {}";
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
});
const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
for (const key of ["window", "document", "navigator", "HTMLElement", "Node", "Event"])
  Object.defineProperty(globalThis, key, {
    value: key === "window" ? dom.window : dom.window[key],
    configurable: true,
  });
const React = await import("react");
globalThis.React = React;
const { render, fireEvent, cleanup, act, waitFor } = await import("@testing-library/react");
const { OsmLocationPicker } = await import("../packages/frontend/src/maps/OsmLocationPicker.tsx");
const { RidePrivateLocationSelector } =
  await import("../packages/frontend/src/rides/RidePrivateLocationSelector.tsx");
const { RideDestinationFields } =
  await import("../packages/frontend/src/rides/RideDestinationFields.tsx");
const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
test("GPS action is offered only once the device-location session exists", async () => {
  const { renderToStaticMarkup } = await import("react-dom/server");
  const props = { initial: null, searchLocations: async () => [], onConfirm() {}, onCancel() {} };
  // Server rendering runs no effects, so no session exists yet.
  const before = new dom.window.DOMParser().parseFromString(
    renderToStaticMarkup(React.createElement(OsmLocationPicker, props)),
    "text/html",
  );
  const unready = [...before.querySelectorAll("button")].find(
    (button) => button.textContent === "Use current location",
  );
  assert.equal(unready?.disabled, true);

  const requests = [];
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: (_done, _fail, options) => requests.push(options) },
  });
  const view = render(React.createElement(OsmLocationPicker, props));
  try {
    const action = view.getByRole("button", { name: "Use current location" });
    await waitFor(() => assert.equal(action.disabled, false));
    // Opening the map already asked once, to center on the device.
    const onOpen = requests.length;
    fireEvent.click(action);
    assert.equal(requests.length, onOpen + 1);
  } finally {
    cleanup();
  }
});

const deferred = () => {
  let resolve;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};
const choose = async (view, method) =>
  act(async () => {
    if (method === "click") maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } });
    if (method === "drag") {
      maps.at(-1).handlers.click({ lngLat: { lng: 11, lat: 35 } });
      markers.at(-1).position = { lng: 10, lat: 36 };
      markers.at(-1).handlers.dragend();
    }
    if (method === "center") fireEvent.click(view.getByText("Select map center"));
    if (method === "gps") fireEvent.click(view.getByText("Use current location"));
    await Promise.resolve();
  });

for (const method of ["click", "drag", "center", "gps"]) {
  for (const upstream of ["reject", "null", "pending", "malformed"]) {
    test(`map/GPS ${method} preserves entered description with ${upstream} reverse lookup`, async () => {
      const committed = [];
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition(done) {
            done({ coords: { latitude: 36, longitude: 10, accuracy: 12 }, timestamp: Date.now() });
          },
        },
      });
      const view = render(
        React.createElement(OsmLocationPicker, {
          initial: null,
          initialLabel: "Entered destination",
          preserveLabelOnMove: true,
          labelMaxLength: 160,
          searchLocations: async () => [],
          reverseLocation: () =>
            upstream === "reject"
              ? Promise.reject(new Error("503"))
              : upstream === "pending"
                ? new Promise(() => {})
                : Promise.resolve(upstream === "null" ? null : {}),
          onConfirm: (point, label) => committed.push({ ...point, label }),
          onCancel() {},
        }),
      );
      try {
        await choose(view, method);
        await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
        fireEvent.click(view.getByText("Confirm location"));
        fireEvent.click(view.getByText("Confirm location"));
        assert.deepEqual(committed, [
          { latitude: 36, longitude: 10, label: "Entered destination" },
        ]);
      } finally {
        cleanup();
      }
    });
  }
}

test("search results remain confirmable after map initialization fails and map error stays visible", async () => {
  mapFails = true;
  const committed = [];
  const pending = deferred();
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: () => pending.promise,
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: "Tunis" } });
    fireEvent.click(view.getByText("Search"));
    await act(async () =>
      pending.resolve([{ latitude: 36, longitude: 10, label: "Found address" }]),
    );
    fireEvent.click(view.getByRole("button", { name: "Found address" }));
    assert.match(view.getByRole("alert").textContent, /Map unavailable/);
    assert.equal(view.getByText("Select map center").disabled, true);
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "Found address" }]);
  } finally {
    mapFails = false;
    cleanup();
  }
});

test("an empty raster batch disables map selection but preserves GPS, description and retry", async () => {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(done) {
        done({ coords: { latitude: 36, longitude: 10, accuracy: 12 }, timestamp: Date.now() });
      },
    },
  });
  const confirmed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 35, longitude: 9 },
      initialLabel: "Saved point",
      searchLocations: async () => [],
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel() {},
    }),
  );

  try {
    const failed = maps.at(-1);
    const sourceId = "openstreetmap";
    await act(async () => {
      failed.handlers.sourcedata({ sourceId, sourceDataType: "content" });
      failed.handlers.sourcedataloading({ sourceId, tile: {} });
      failed.handlers.idle();
    });
    assert.equal(failed.removed, true);
    assert.match(view.getByRole("alert").textContent, /Map unavailable/);
    assert.equal(view.getByText("Select map center").disabled, true);
    assert.equal(view.getByLabelText("Location description").value, "Saved point");

    fireEvent.click(view.getByText("Use current location"));
    await waitFor(() => assert.equal(view.getByLabelText("Location description").value, ""));
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "GPS point" },
    });
    assert.equal(view.getByText("Confirm location").disabled, false);

    fireEvent.click(view.getByText("Retry map"));
    const recovered = maps.at(-1);
    assert.notEqual(recovered, failed);
    assert.deepEqual(markers.at(-1).position, { lng: 10, lat: 36 });
    await act(async () => {
      recovered.handlers.sourcedataloading({ sourceId, tile: {} });
      recovered.handlers.error({ tile: {} });
      recovered.handlers.sourcedata({ sourceId, tile: {} });
      recovered.handlers.idle();
    });
    assert.equal(view.queryByRole("alert"), null);
    assert.equal(view.getByText("Select map center").disabled, false);
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed, [{ latitude: 36, longitude: 10, label: "GPS point" }]);
  } finally {
    cleanup();
  }
});

test("a style or source error disables map selection but preserves the saved point, then Retry recovers", async () => {
  const confirmed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 35, longitude: 9 },
      initialLabel: "Saved point",
      searchLocations: async () => [],
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel() {},
    }),
  );

  try {
    const failed = maps.at(-1);
    // An error that is not a tile request is a style/source/WebGL failure.
    await act(async () => failed.handlers.error(new Error("style failed")));
    assert.equal(failed.removed, true);
    assert.match(view.getByRole("alert").textContent, /Map unavailable/);
    assert.equal(view.getByText("Select map center").disabled, true);
    assert.equal(view.getByLabelText("Location description").value, "Saved point");
    assert.equal(view.getByText("Confirm location").disabled, false);

    fireEvent.click(view.getByText("Retry map"));
    assert.notEqual(maps.at(-1), failed);
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed, [{ latitude: 35, longitude: 9, label: "Saved point" }]);
  } finally {
    cleanup();
  }
});

test("private moved points require a fresh explicit description and enforce its length", async () => {
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 1, longitude: 2 },
      initialLabel: "Old address",
      searchLocations: async () => [],
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    await choose(view, "click");
    assert.equal(view.getByText("Confirm location").disabled, true);
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "A".repeat(241) },
    });
    assert.equal(view.getByText("Confirm location").disabled, true);
    assert.match(view.getByRole("alert").textContent, /240/);
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "Beside the blue gate" },
    });
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "Beside the blue gate" }]);
  } finally {
    cleanup();
  }
});

test("invalid coordinates never become confirmable and zero coordinates remain valid", async () => {
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      initialLabel: "Description",
      preserveLabelOnMove: true,
      searchLocations: async () => [],
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 91 } }));
    assert.equal(view.getByText("Confirm location").disabled, true);
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 0, lat: 0 } }));
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 0, longitude: 0, label: "Description" }]);
  } finally {
    cleanup();
  }
});

test("cancel invalidates pending GPS and search even if the parent keeps the picker mounted", async () => {
  let gps;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(done) {
        gps = done;
      },
    },
  });
  const pending = deferred();
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: () => pending.promise,
      onConfirm: (...value) => committed.push(value),
      onCancel() {},
    }),
  );
  try {
    fireEvent.click(view.getByText("Use current location"));
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: "Find" } });
    fireEvent.click(view.getByText("Search"));
    fireEvent.click(view.getByText("Cancel"));
    await act(async () => {
      gps({ coords: { latitude: 36, longitude: 10, accuracy: 12 }, timestamp: Date.now() });
      pending.resolve([{ label: "Late", latitude: 36, longitude: 10 }]);
    });
    assert.equal(view.queryByRole("button", { name: "Late" }), null);
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, []);
  } finally {
    cleanup();
  }
});

test("private selector handles expired search authentication through the existing app transport", async () => {
  const previousFetch = globalThis.fetch;
  let signIns = 0;
  globalThis.fetch = async (input) =>
    String(input).includes("locations/search")
      ? Response.json(
          { error: { code: "AUTH_REQUIRED", message: "Sign in required" } },
          { status: 401 },
        )
      : Response.json([]);
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      {
        transport: {
          baseUrl: "http://localhost",
          onAuthenticationRequired() {
            signIns++;
          },
        },
      },
      React.createElement(RidePrivateLocationSelector, {
        title: "Private pickup",
        value: null,
        onChange() {},
      }),
    ),
  );
  try {
    fireEvent.click(view.getByText("Choose private pickup"));
    await view.findByLabelText("Address or place");
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: "Find" } });
    fireEvent.click(view.getByText("Search"));
    await waitFor(() => assert.equal(signIns, 1));
    assert.match(view.getByRole("alert").textContent, /Sign in required/);
    assert.doesNotMatch(view.getByRole("alert").textContent, /search is unavailable/);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});

test("custom destination keeps its text, saves a point, and clears it when destination text changes", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json([]);
  let destination;
  function Form() {
    const [value, setValue] = React.useState({
      type: "CUSTOM",
      eventId: "",
      placeId: "",
      customDestinationLabel: "Entered venue",
    });
    destination = value;
    return React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideDestinationFields, { destination: value, onChange: setValue }),
    );
  }
  const view = render(React.createElement(Form));
  try {
    const mapsBeforeOpen = maps.length;
    fireEvent.click(view.getByRole("button", { name: "MAP" }));
    await view.findByText("Confirm location");
    await waitFor(() => {
      assert.ok(maps.length > mapsBeforeOpen);
      assert.equal(view.getByText("Select map center").disabled, false);
    });
    await choose(view, "click");
    fireEvent.click(view.getByText("Confirm location"));
    assert.equal(destination.customDestinationLabel, "Entered venue");
    assert.deepEqual(destination.customDestinationLocation, { latitude: 36, longitude: 10 });
    fireEvent.change(view.getByLabelText("Address or approved place"), {
      target: { value: "Different venue" },
    });
    assert.equal(destination.customDestinationLocation, null);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});

test("search failure without WebGL remains visible and GPS still supplies a point", async () => {
  mapFails = true;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(done) {
        done({ coords: { latitude: 0, longitude: 0, accuracy: 12 }, timestamp: Date.now() });
      },
    },
  });
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: async () => {
        throw new Error("503");
      },
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: "Find" } });
    fireEvent.click(view.getByText("Search"));
    await view.findByText(/Address search is unavailable/);
    assert.ok(view.getByText(/Map unavailable/));
    fireEvent.click(view.getByText("Use current location"));
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "My chosen point" },
    });
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    mapFails = false;
    fireEvent.click(view.getByRole("button", { name: "Retry map" }));
    await waitFor(() => assert.equal(view.getByText("Select map center").disabled, false));
    assert.deepEqual(markers.at(-1).position, { lng: 0, lat: 0 });
    assert.equal(view.getByLabelText("Location description").value, "My chosen point");
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 0, longitude: 0, label: "My chosen point" }]);
  } finally {
    mapFails = false;
    cleanup();
  }
});

test("obsolete searches cannot replace a later GPS selection or survive unmount", async () => {
  const pending = deferred();
  const committed = [];
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(done) {
        done({ coords: { latitude: 36, longitude: 10, accuracy: 12 }, timestamp: Date.now() });
      },
    },
  });
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: () => pending.promise,
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: "Find" } });
    fireEvent.click(view.getByText("Search"));
    fireEvent.click(view.getByText("Use current location"));
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "GPS description" },
    });
    await act(async () =>
      pending.resolve([{ label: "Obsolete candidate", latitude: 1, longitude: 2 }]),
    );
    assert.equal(view.queryByRole("button", { name: "Obsolete candidate" }), null);
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "GPS description" }]);
    view.unmount();
    assert.equal(maps.at(-1).removed, true);
  } finally {
    cleanup();
  }
});

test("entering a description while GPS is pending does not discard the requested coordinates", async () => {
  let finishGps;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(done) {
        finishGps = done;
      },
    },
  });
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: async () => [],
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.click(view.getByText("Use current location"));
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "By the gate" },
    });
    act(() =>
      finishGps({ coords: { latitude: 36, longitude: 10, accuracy: 12 }, timestamp: Date.now() }),
    );
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "By the gate" }]);
  } finally {
    cleanup();
  }
});

test("a new private-point description entered during GPS selection is preserved", async () => {
  let finishGps;
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(done) {
        finishGps = done;
      },
    },
  });
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 1, longitude: 2 },
      initialLabel: "Old private point",
      searchLocations: async () => [],
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.click(view.getByText("Use current location"));
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "New private point description" },
    });
    act(() =>
      finishGps({ coords: { latitude: 36, longitude: 10, accuracy: 12 }, timestamp: Date.now() }),
    );
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [
      { latitude: 36, longitude: 10, label: "New private point description" },
    ]);
  } finally {
    cleanup();
  }
});

test("saved private description is not copied into address search", async () => {
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 1, longitude: 2 },
      initialLabel: "Private pickup",
      searchLocations: async () => [],
      onConfirm() {},
      onCancel() {},
    }),
  );
  try {
    assert.equal(view.getByLabelText("Address or place").value, "");
    assert.equal(view.getByLabelText("Location description").value, "Private pickup");
  } finally {
    cleanup();
  }
});

test("an explicit address lookup preserves the selected coordinates and cannot replace a newer typed label", async () => {
  const pending = deferred();
  const confirmed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 36, longitude: 10 },
      initialLabel: "Initial address",
      searchLocations: async () => [],
      lookupAddress: () => pending.promise,
      onConfirm: (point, label) => confirmed.push({ point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.click(view.getByRole("button", { name: "Look up address for selected point" }));
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "Confirmed gate" },
    });
    await act(async () => pending.resolve({ latitude: 0, longitude: 0, label: "Older result" }));
    fireEvent.click(view.getByRole("button", { name: "Confirm location" }));
    assert.deepEqual(confirmed, [
      { point: { latitude: 36, longitude: 10 }, label: "Confirmed gate" },
    ]);
  } finally {
    cleanup();
  }
});

test("opt-in labels map taps and drag ends without letting a stale lookup replace the latest point", async () => {
  const requests = [];
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: async () => [],
      lookupAddress: (point, signal) => {
        const lookup = deferred();
        requests.push({ ...lookup, point, signal });
        return lookup.promise;
      },
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 2, lat: 1 } }));
    assert.equal(requests.length, 0);
    fireEvent.click(
      view.getByRole("checkbox", { name: "Look up addresses automatically as I move the point" }),
    );
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    assert.deepEqual(requests[0].point, { longitude: 10, latitude: 36 });
    act(() => {
      const marker = markers.at(-1);
      marker.position = { lng: 11, lat: 37 };
      marker.handlers.dragend();
    });
    assert.equal(requests[0].signal.aborted, true);
    assert.deepEqual(requests[1].point, { longitude: 11, latitude: 37 });
    await act(async () =>
      requests[1].resolve({ latitude: 0, longitude: 0, label: "Current address" }),
    );
    await act(async () =>
      requests[0].resolve({ latitude: 36, longitude: 10, label: "Old address" }),
    );
    fireEvent.click(view.getByRole("button", { name: "Confirm location" }));
    assert.deepEqual(committed, [{ latitude: 37, longitude: 11, label: "Current address" }]);
  } finally {
    cleanup();
  }
});

test("automatic-by-default describes a tapped point at once and a failed lookup keeps the selected point", async () => {
  const committed = [];
  let attempt = 0;
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      automaticAddressByDefault: true,
      searchLocations: async () => [],
      lookupAddress: async (point) => {
        if (++attempt === 1) return { ...point, label: "Rue du Lac" };
        throw new Error("geocoder down");
      },
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    assert.equal(
      view.getByRole("checkbox", { name: "Look up addresses automatically as I move the point" })
        .checked,
      true,
    );
    await act(async () => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    await waitFor(() =>
      assert.equal(view.getByLabelText("Location description").value, "Rue du Lac"),
    );
    await act(async () => maps.at(-1).handlers.click({ lngLat: { lng: 11, lat: 37 } }));
    await waitFor(() => assert.ok(view.getByRole("alert")));
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "Gate 2" },
    });
    fireEvent.click(view.getByRole("button", { name: "Confirm location" }));
    assert.deepEqual(committed, [{ latitude: 37, longitude: 11, label: "Gate 2" }]);
  } finally {
    cleanup();
  }
});

test("a device-acquired position is never geocoded automatically and drops an address that described another point", async () => {
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(success) {
        success({ coords: { latitude: 50, longitude: 20, accuracy: 10 }, timestamp: Date.now() });
      },
    },
  });
  const lookups = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      automaticAddressByDefault: true,
      preserveLabelOnMove: true,
      searchLocations: async () => [],
      lookupAddress: async (point) => {
        lookups.push(point);
        return { ...point, label: "Rue du Lac" };
      },
      onConfirm() {},
      onCancel() {},
    }),
  );
  try {
    await act(async () => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    await waitFor(() =>
      assert.equal(view.getByLabelText("Location description").value, "Rue du Lac"),
    );
    fireEvent.click(view.getByText("Use current location"));
    await waitFor(() => assert.equal(view.getByLabelText("Location description").value, ""));
    assert.equal(lookups.length, 1, "only the tapped point was sent to the geocoder");
    fireEvent.click(view.getByRole("button", { name: "Look up address for selected point" }));
    await waitFor(() => assert.equal(lookups.length, 2));
  } finally {
    cleanup();
  }
});

test("GPS-first discards an unconfirmed device point after permission loss", async () => {
  const permission = new window.EventTarget();
  permission.state = "granted";
  Object.defineProperty(navigator, "permissions", {
    configurable: true,
    value: { query: async () => permission },
  });
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(success) {
        success({ coords: { latitude: 36, longitude: 10, accuracy: 10 }, timestamp: Date.now() });
      },
    },
  });
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      presentation: "gps-first",
      initialLabel: "Meeting place",
      searchLocations: async () => [],
      onConfirm: () => assert.fail("A revoked draft cannot be confirmed"),
      onCancel() {},
    }),
  );
  try {
    fireEvent.click(view.getByRole("button", { name: "Use current location" }));
    const confirm = view.getByRole("button", { name: "Confirm location" });
    await waitFor(() => assert.equal(confirm.disabled, false));
    await act(async () => {
      permission.state = "denied";
      permission.dispatchEvent(new window.Event("change"));
    });
    assert.equal(confirm.disabled, true);
    assert.match(view.getByRole("alert").textContent, /Location permission changed/);
  } finally {
    cleanup();
    Reflect.deleteProperty(navigator, "permissions");
  }
});
