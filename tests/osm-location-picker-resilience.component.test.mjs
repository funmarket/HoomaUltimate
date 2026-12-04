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
  remove() {
    this.removed = true;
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
  test(`${method} selection reverse-resolves and confirms the same coordinates`, async () => {
    const committed = [];
    const reversed = [];
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition(done) {
          done({ coords: { latitude: 36, longitude: 10 } });
        },
      },
    });
    const view = render(
      React.createElement(OsmLocationPicker, {
        initial: null,
        searchLocations: async () => [],
        reverseLocation: async (latitude, longitude) => {
          reversed.push({ latitude, longitude });
          return { latitude, longitude, label: `Point ${latitude}, ${longitude}` };
        },
        onConfirm: (point, label) => committed.push({ ...point, label }),
        onCancel() {},
      }),
    );
    try {
      await choose(view, method);
      await waitFor(() =>
        assert.equal(view.getByLabelText("Address or place").value, "Point 36, 10"),
      );
      assert.equal(view.getByText("Confirm location").disabled, false);
      fireEvent.click(view.getByText("Confirm location"));
      assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "Point 36, 10" }]);
      assert.ok(reversed.length >= 1);
      assert.deepEqual(reversed.at(-1), { latitude: 36, longitude: 10 });
    } finally {
      cleanup();
    }
  });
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

test("map selection resolves a readable address and confirms that address with its coordinates", async () => {
  const reverseCalls = [];
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: async () => [],
      reverseLocation: async (latitude, longitude) => {
        reverseCalls.push({ latitude, longitude });
        return { latitude, longitude, label: "Tunis, Tunisia" };
      },
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10.18, lat: 36.8 } }));
    await waitFor(() =>
      assert.equal(view.getByLabelText("Address or place").value, "Tunis, Tunisia"),
    );
    assert.deepEqual(reverseCalls, [{ latitude: 36.8, longitude: 10.18 }]);
    assert.equal(view.queryByLabelText("Location description"), null);
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36.8, longitude: 10.18, label: "Tunis, Tunisia" }]);
  } finally {
    cleanup();
  }
});

test("search opens with the entered address and selected result replaces the saved label and point", async () => {
  const searched = [];
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 36.8, longitude: 10.18 },
      initialLabel: "Typed destination",
      searchLocations: async (query) => {
        searched.push(query);
        return [{ latitude: 36.81, longitude: 10.19, label: "Resolved destination" }];
      },
      reverseLocation: async () => null,
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    const input = view.getByLabelText("Address or place");
    assert.equal(input.value, "Typed destination");
    fireEvent.click(view.getByText("Search"));
    await view.findByText("Resolved destination");
    fireEvent.click(view.getByText("Resolved destination"));
    await waitFor(() => assert.equal(input.value, "Resolved destination"));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(searched, ["Typed destination"]);
    assert.deepEqual(committed, [
      { latitude: 36.81, longitude: 10.19, label: "Resolved destination" },
    ]);
  } finally {
    cleanup();
  }
});

test("private pickup selection uses the authenticated Ride reverse-location endpoint", async () => {
  const previousFetch = globalThis.fetch;
  const requested = [];
  globalThis.fetch = async (input, init = {}) => {
    requested.push({ url: String(input), init });
    return Response.json({ latitude: 36.8, longitude: 10.18, label: "Private pickup address" });
  };
  let saved;
  function Form() {
    const [value, setValue] = React.useState(null);
    saved = value;
    return React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RidePrivateLocationSelector, {
        title: "Private pickup point",
        value,
        onChange: setValue,
      }),
    );
  }
  const before = maps.length;
  const view = render(React.createElement(Form));
  try {
    fireEvent.click(view.getByText("Choose private pickup point"));
    await view.findByLabelText("Address or place");
    await waitFor(() => assert.equal(maps.length, before + 1));
    assert.equal(typeof maps.at(-1).handlers.click, "function");
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10.18, lat: 36.8 } }));
    await waitFor(() => assert.ok(requested.length));
    assert.equal(requested[0].url, "http://localhost/api/v1/rides/locations/reverse");
    assert.deepEqual(JSON.parse(requested[0].init.body), {
      latitude: 36.8,
      longitude: 10.18,
    });
    assert.equal(view.getByLabelText("Address or place").value, "Private pickup address");
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(saved, {
      latitude: 36.8,
      longitude: 10.18,
      label: "Private pickup address",
    });
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});

test("private moved points use the reverse-resolved address instead of retaining a stale label", async () => {
  const committed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 1, longitude: 2 },
      initialLabel: "Old address",
      searchLocations: async () => [],
      reverseLocation: async (latitude, longitude) => ({
        latitude,
        longitude,
        label: "New address",
      }),
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    await choose(view, "click");
    await waitFor(() => assert.equal(view.getByLabelText("Address or place").value, "New address"));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "New address" }]);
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
      searchLocations: async () => [],
      reverseLocation: async (latitude, longitude) => ({
        latitude,
        longitude,
        label: `Point ${latitude}, ${longitude}`,
      }),
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 91 } }));
    assert.equal(view.getByText("Confirm location").disabled, true);
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 0, lat: 0 } }));
    await waitFor(() => assert.equal(view.getByLabelText("Address or place").value, "Point 0, 0"));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 0, longitude: 0, label: "Point 0, 0" }]);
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
      gps({ coords: { latitude: 36, longitude: 10 } });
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

test("private point reverse lookup preserves authentication handling", async () => {
  const previousFetch = globalThis.fetch;
  let signIns = 0;
  globalThis.fetch = async () =>
    Response.json(
      { error: { code: "AUTH_REQUIRED", message: "Sign in required" } },
      { status: 401 },
    );
  const before = maps.length;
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
    await waitFor(() => assert.equal(maps.length, before + 1));
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    await waitFor(() => assert.equal(signIns, 1));
    assert.match(view.getByRole("alert").textContent, /Sign in required/);
    assert.equal(view.getByText("Confirm location").disabled, true);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});

test("custom destination keeps its text, saves a point, and clears it when destination text changes", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input) =>
    String(input).includes("locations/reverse")
      ? Response.json({ latitude: 36, longitude: 10, label: "Resolved venue" })
      : Response.json([]);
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
    fireEvent.click(view.getByText("Choose on map"));
    await view.findByText("Confirm location");
    await choose(view, "click");
    await waitFor(() =>
      assert.equal(view.getByLabelText("Address or place").value, "Resolved venue"),
    );
    fireEvent.click(view.getByText("Confirm location"));
    assert.equal(destination.customDestinationLabel, "Resolved venue");
    assert.deepEqual(destination.customDestinationLocation, { latitude: 36, longitude: 10 });
    fireEvent.change(view.getByLabelText("Destination address or place"), {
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
        done({ coords: { latitude: 0, longitude: 0 } });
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
      reverseLocation: async (latitude, longitude) => ({
        latitude,
        longitude,
        label: "Resolved current location",
      }),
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
    await waitFor(() =>
      assert.equal(view.getByLabelText("Address or place").value, "Resolved current location"),
    );
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [
      { latitude: 0, longitude: 0, label: "Resolved current location" },
    ]);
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
        done({ coords: { latitude: 36, longitude: 10 } });
      },
    },
  });
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      searchLocations: () => pending.promise,
      reverseLocation: async (latitude, longitude) => ({
        latitude,
        longitude,
        label: "GPS address",
      }),
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: "Find" } });
    fireEvent.click(view.getByText("Search"));
    fireEvent.click(view.getByText("Use current location"));
    await act(async () =>
      pending.resolve([{ label: "Obsolete candidate", latitude: 1, longitude: 2 }]),
    );
    assert.equal(view.queryByRole("button", { name: "Obsolete candidate" }), null);
    await waitFor(() => assert.equal(view.getByLabelText("Address or place").value, "GPS address"));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "GPS address" }]);
    view.unmount();
    assert.equal(maps.at(-1).removed, true);
  } finally {
    cleanup();
  }
});

test("editing the search query invalidates a pending GPS response", async () => {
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
      reverseLocation: async (latitude, longitude) => ({
        latitude,
        longitude,
        label: `GPS ${latitude}, ${longitude}`,
      }),
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.click(view.getByText("Use current location"));
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: "Tunis" } });
    act(() => finishGps({ coords: { latitude: 36, longitude: 10 } }));
    assert.equal(view.getByText("Confirm location").disabled, true);
    assert.equal(view.getByLabelText("Address or place").value, "Tunis");
    assert.deepEqual(committed, []);
  } finally {
    cleanup();
  }
});

test("GPS reverse-resolves a replacement for a saved private point", async () => {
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
      reverseLocation: async (latitude, longitude) => ({
        latitude,
        longitude,
        label: "New private point",
      }),
      onConfirm: (point, label) => committed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    fireEvent.click(view.getByText("Use current location"));
    act(() => finishGps({ coords: { latitude: 36, longitude: 10 } }));
    await waitFor(() =>
      assert.equal(view.getByLabelText("Address or place").value, "New private point"),
    );
    assert.equal(view.getByText("Confirm location").disabled, false);
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(committed, [{ latitude: 36, longitude: 10, label: "New private point" }]);
  } finally {
    cleanup();
  }
});
