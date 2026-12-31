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
  keyboard = { disableRotation() {} };
  touchZoomRotate = { disableRotation() {} };
  center;
  constructor(options = {}) {
    if (constructorFails) throw new Error("WebGL unavailable");
    this.options = options;
    this.center = { lng: options.center?.[0] ?? 0, lat: options.center?.[1] ?? 0 };
    maps.push(this);
  }
  sources = new Map();
  layers = new Map();
  isStyleLoaded() {
    return true;
  }
  getSource(id) {
    return this.sources.get(id);
  }
  getLayer(id) {
    return this.layers.get(id);
  }
  addSource(id, source) {
    this.sources.set(id, source);
  }
  addLayer(layer) {
    this.layers.set(layer.id, layer);
  }
  getContainer() {
    return this.options.container;
  }
  fitBounds() {}
  off() {}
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
for (const name of [
  "window",
  "document",
  "navigator",
  "HTMLElement",
  "Node",
  "Event",
  "getComputedStyle",
])
  Object.defineProperty(globalThis, name, {
    value: name === "window" ? dom.window : dom.window[name],
    configurable: true,
  });
const React = await import("react");
const { MemoryRouter } = await import("react-router-dom");
globalThis.React = React;
const { render, fireEvent, cleanup, act, waitFor } = await import("@testing-library/react");
const { OsmLocationPicker } = await import("../packages/frontend/src/maps/OsmLocationPicker.tsx");
const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
const { RoutedFrontendProvider } = await import("./helpers/routed-frontend.ts");
const { RideDestinationFields } =
  await import("../packages/frontend/src/rides/RideDestinationFields.tsx");
const { RideRequestDetailPage } =
  await import("../packages/frontend/src/rides/RideRequestDetailPage.tsx");
const { RideOfferDetailPage } =
  await import("../packages/frontend/src/rides/RideOfferDetailPage.tsx");
const { RideOffersPage } = await import("../packages/frontend/src/rides/RideOffersPage.tsx");
const { RideRequestsPage } = await import("../packages/frontend/src/rides/RideRequestsPage.tsx");
const { RideGatewayPage } = await import("../packages/frontend/src/rides/RideGatewayPage.tsx");
const { RideRequestCreatePage } =
  await import("../packages/frontend/src/rides/RideRequestCreatePage.tsx");
const { RideMinePage } = await import("../packages/frontend/src/rides/RideMinePage.tsx");
const { RidePrivateMeetingPointMap } =
  await import("../packages/frontend/src/rides/RidePrivateMeetingPointMap.tsx");
const { OsmRasterMap } = await import("../packages/frontend/src/maps/OsmRasterMap.tsx");

test("the deferred viewer mounts near the viewport and releases its renderer offscreen", async () => {
  const { DeferredOsmRasterMap } =
    await import("../packages/frontend/src/maps/DeferredOsmRasterMap.tsx");
  let report;
  let disconnects = 0;
  class Observer {
    constructor(callback) {
      report = (isIntersecting) => callback([{ isIntersecting }]);
    }
    observe() {}
    disconnect() {
      disconnects++;
    }
  }
  window.IntersectionObserver = globalThis.IntersectionObserver = Observer;
  const before = maps.length;
  const view = render(
    React.createElement(DeferredOsmRasterMap, { latitude: 36.8, longitude: 10.2, label: "Venue" }),
  );
  try {
    assert.equal(maps.length, before);
    await act(async () => report(true));
    await waitFor(() => assert.equal(maps.length, before + 1));
    await act(async () => report(false));
    assert.equal(maps.at(-1).removed, true);
    await act(async () => report(true));
    assert.equal(maps.length, before + 2);
  } finally {
    view.unmount();
    delete window.IntersectionObserver;
    delete globalThis.IntersectionObserver;
  }
  assert.equal(disconnects, 1);
  assert.equal(maps.at(-1).removed, true);
});

test("removing driving geometry disposes the route renderer before showing venue tiles", () => {
  const coordinates = { latitude: 36.8, longitude: 10.2, label: "Venue" };
  const geometry = {
    type: "LineString",
    coordinates: [
      [10.1, 36.7],
      [10.2, 36.8],
    ],
  };
  const view = render(
    React.createElement(OsmRasterMap, { ...coordinates, routeGeometry: geometry }),
  );
  try {
    const privateMap = maps.at(-1);
    assert.ok(privateMap.options.style.sources.openstreetmap, "a route is drawn over the streets");
    assert.ok(privateMap.getSource("hooma-driving-route"));
    view.rerender(React.createElement(OsmRasterMap, coordinates));
    assert.equal(privateMap.removed, true);
    assert.notEqual(maps.at(-1), privateMap);
    assert.ok(maps.at(-1).options.style.sources.openstreetmap);
    assert.equal(maps.at(-1).getSource("hooma-driving-route"), undefined);
  } finally {
    view.unmount();
  }
});

test("a failed shared map can retry after its renderer becomes available", async () => {
  const before = maps.length;
  constructorFails = true;
  const view = render(
    React.createElement(OsmRasterMap, { latitude: 36.8, longitude: 10.2, label: "Venue" }),
  );
  try {
    await view.findByRole("button", { name: "Retry map" });
    constructorFails = false;
    fireEvent.click(view.getByRole("button", { name: "Retry map" }));
    await waitFor(() => assert.equal(maps.length, before + 1));
    assert.equal(view.queryByRole("button", { name: "Retry map" }), null);
  } finally {
    constructorFails = false;
    view.unmount();
  }
});

test("authorized private meeting-point coordinates render on the shared street map", async () => {
  const before = maps.length;
  const view = render(
    React.createElement(RidePrivateMeetingPointMap, {
      meetingPoint: {
        id: "meeting-point-test",
        participationId: "participation-test",
        label: "Gate 3",
        latitude: 36.8,
        longitude: 10.2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
    }),
  );
  try {
    await waitFor(() => assert.equal(maps.length, before + 1));
    assert.deepEqual(maps.at(-1).options.center, [10.2, 36.8]);
    assert.ok(maps.at(-1).options.style.sources.openstreetmap);
    assert.equal(view.getByLabelText("Map of Private meeting point: Gate 3").tagName, "SECTION");
  } finally {
    view.unmount();
  }
});

test("every Ride stop, the second too, opens a street map with search and saves the tapped point", async () => {
  const { RideStopsEditor, stopDraftsFromStops, waypointInputsFromDrafts } =
    await import("../packages/frontend/src/rides/RideStopsEditor.tsx");
  const original = {
    sequence: 0,
    placeId: null,
    areaLabel: "North gate",
    latitude: 36.8,
    longitude: 10.2,
  };
  const previousFetch = globalThis.fetch;
  let reverseReads = 0;
  globalThis.fetch = async (_input, init) => {
    reverseReads++;
    const point = JSON.parse(init?.body ?? "{}");
    return Response.json({
      label: "12 Rue du Lac, Ariana",
      latitude: point.latitude,
      longitude: point.longitude,
      external: {
        provider: "openstreetmap",
        names: {},
        address: { locality: "Ariana", countryCode: "TN" },
      },
    });
  };
  let saved = [];
  function Editor() {
    const [stops, setStops] = React.useState(() => stopDraftsFromStops([original]));
    saved = waypointInputsFromDrafts(stops);
    return React.createElement(RideStopsEditor, {
      stops,
      onChange: setStops,
    });
  }
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://api.test" } },
      React.createElement(Editor),
    ),
  );
  const movePoint = () =>
    act(() => maps.at(-1).handlers.click({ lngLat: { lat: 36.81, lng: 10.21 } }));
  try {
    const before = maps.length;
    fireEvent.click(view.getByRole("button", { name: "Add a stop" }));
    fireEvent.click(view.getAllByRole("button", { name: "MAP" })[1]);
    await view.findByRole("button", { name: "Hide map" });
    await waitFor(() => assert.equal(maps.length, before + 1));
    assert.ok(maps.at(-1).options.style.sources.openstreetmap);
    assert.deepEqual(
      [maps.at(-1).options.center, maps.at(-1).options.zoom],
      [[original.longitude, original.latitude], 12],
      "an empty stop opens near the last known point, not on the whole world",
    );
    assert.equal(view.getByLabelText("Stop 2 area").tagName, "INPUT");
    assert.ok(view.getByRole("button", { name: "Use my location" }));
    movePoint();
    await view.findByText("Others see only: Ariana, Tunisia");
    assert.equal(
      reverseReads,
      1,
      "one reverse lookup supplies both the private address and its public area",
    );
    assert.deepEqual(saved, [
      original,
      {
        sequence: 1,
        placeId: null,
        areaLabel: "Ariana, Tunisia",
        latitude: 36.81,
        longitude: 10.21,
      },
    ]);
  } finally {
    view.unmount();
    globalThis.fetch = previousFetch;
  }
});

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
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "Point -90, -179" },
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
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "Point 0, 0" },
    });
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

test("search selection replaces a staged map point without a reverse lookup", async () => {
  let reverseCalls = 0;
  const confirmed = [];
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      prefillSearch: true,
      initialLabel: "Previous address",
      preserveLabelOnMove: true,
      searchLocations: async () => [{ label: "New candidate", latitude: 41, longitude: 12 }],
      reverseLocation: () => {
        reverseCalls++;
        return new Promise(() => {});
      },
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    assert.equal(view.getByLabelText("Address or place").value, "Previous address");
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    fireEvent.change(view.getByLabelText("Address or place"), {
      target: { value: "New candidate" },
    });
    fireEvent.click(view.getByText("Search"));
    fireEvent.click(await view.findByText("New candidate"));
    assert.equal(view.getByText("Confirm location").disabled, false);
    assert.equal(reverseCalls, 0);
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

test("typing searches once after a pause; short and prefilled text never search", async (t) => {
  const searches = [];
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: null,
      prefillSearch: true,
      initialLabel: "Saved address",
      searchLocations: async (query) => {
        searches.push(query);
        return [{ label: `${query} result`, latitude: 36, longitude: 10 }];
      },
      onConfirm() {},
      onCancel() {},
    }),
  );
  try {
    const input = view.getByLabelText("Address or place");
    act(() => t.mock.timers.tick(5_000));
    fireEvent.change(input, { target: { value: "Tu" } });
    act(() => t.mock.timers.tick(5_000));
    assert.deepEqual(searches, []);
    for (const value of ["Tun", "Tuni", "Tunis"]) {
      fireEvent.change(input, { target: { value } });
      act(() => t.mock.timers.tick(400));
    }
    assert.deepEqual(searches, []);
    await act(async () => t.mock.timers.tick(1_000));
    assert.deepEqual(searches, ["Tunis"]);
    assert.ok(view.getByText("Tunis result"));
    fireEvent.change(input, { target: { value: "Sfax" } });
    fireEvent.click(view.getByText("Search"));
    await act(async () => t.mock.timers.tick(5_000));
    assert.deepEqual(searches, ["Tunis", "Sfax"]);
  } finally {
    cleanup();
  }
});

test("the OpenStreetMap credit sits under the map box, not inside it", async () => {
  const before = maps.length;
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: { latitude: 36.8, longitude: 10.18, label: "Tunis" },
      onConfirm() {},
      onCancel() {},
    }),
  );
  try {
    await waitFor(() => assert.equal(maps.length, before + 1));
    assert.equal(maps.at(-1).options.attributionControl, false);
    const credit = view.getByRole("link", { name: "OpenStreetMap contributors" });
    const box = view.getByRole("region", { name: "Choose location on map" });
    assert.equal(credit.getAttribute("href"), "https://www.openstreetmap.org/copyright");
    assert.equal(box.contains(credit), false);
    assert.ok(box.compareDocumentPosition(credit) & window.Node.DOCUMENT_POSITION_FOLLOWING);
  } finally {
    cleanup();
  }
});

test("single address field: typing searches, and a result or tap applies with no confirm step", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const applied = [];
  const text = {
    searching: "s",
    locating: "l",
    lookingUp: "u",
    noResults: "n",
    locationFailed: "f",
    useCurrentLocation: "Here",
  };
  function Form() {
    const [value, setValue] = React.useState("");
    return React.createElement(OsmLocationPicker, {
      initial: null,
      addressField: {
        name: "address",
        label: "Address",
        placeholder: "",
        value,
        onType: setValue,
        text,
      },
      searchLocations: async () => [{ label: "Found street", latitude: 36, longitude: 10 }],
      lookupAddress: async () => ({ label: "Tapped street", latitude: 37, longitude: 11 }),
      onConfirm: (point, label) => {
        applied.push({ ...point, label });
        if (label) setValue(label);
      },
      onCancel() {},
    });
  }
  const view = render(React.createElement(Form));
  try {
    assert.equal(view.container.querySelectorAll("input").length, 1);
    for (const gone of ["Search", "Confirm location", "Cancel", "Select map center"])
      assert.equal(view.queryByText(gone), null);
    fireEvent.change(view.getByLabelText("Address"), { target: { value: "Found" } });
    await act(async () => t.mock.timers.tick(1_000));
    fireEvent.click(view.getByText("Found street"));
    assert.deepEqual(applied, [{ latitude: 36, longitude: 10, label: "Found street" }]);
    assert.equal(view.getByLabelText("Address").value, "Found street");
    await act(async () => maps.at(-1).handlers.click({ lngLat: { lng: 11, lat: 37 } }));
    assert.equal(view.getByLabelText("Address").value, "Tapped street");
  } finally {
    cleanup();
  }
});

test("Create Match map selection updates city and country from the same address lookup", async () => {
  const { PlayManualVenueFields } =
    await import("../packages/frontend/src/events/PlayManualVenueFields.tsx");
  const previousFetch = globalThis.fetch;
  let reverseReads = 0;
  globalThis.fetch = async (input) => {
    assert.match(String(input), /\/geolocation\/reverse$/);
    reverseReads++;
    return Response.json({
      label: "Avenue de Paris",
      latitude: 48.85,
      longitude: 2.35,
      external: {
        provider: "openstreetmap",
        names: {},
        address: { locality: "Paris", countryCode: "FR" },
      },
    });
  };
  let venue;
  function Form() {
    const [value, setValue] = React.useState({
      name: "",
      address: "",
      pin: null,
      city: null,
      countryCode: null,
    });
    venue = value;
    return React.createElement(PlayManualVenueFields, { value, onChange: setValue });
  }
  const before = maps.length;
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(Form),
    ),
  );
  try {
    await waitFor(() => assert.equal(maps.length, before + 1));
    await act(async () => maps.at(-1).handlers.click({ lngLat: { lat: 48.85, lng: 2.35 } }));
    await waitFor(() => assert.equal(venue.countryCode, "FR"));
    assert.equal(venue.city, "Paris");
    assert.equal(venue.address, "Avenue de Paris");
    assert.equal(view.getByLabelText("City").value, "Paris");
    assert.equal(view.getByRole("combobox", { name: "Country" }).value, "FR");
    assert.equal(reverseReads, 1);
  } finally {
    view.unmount();
    globalThis.fetch = previousFetch;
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

test("Pick Me Up detail shows the owner pickup on the street map and removes it on access loss", async () => {
  const previousFetch = globalThis.fetch;
  const now = Date.now();
  const createdAt = new Date(now).toISOString();
  const publicRequest = {
    id: "request-1",
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Tunis" },
    pickupAreaLabel: "Central Tunis",
    desiredDepartureAt: new Date(now + 60 * 60_000).toISOString(),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: new Date(now + 120 * 60_000).toISOString(),
    createdAt,
    updatedAt: createdAt,
  };
  const ownerRequest = {
    ...publicRequest,
    requesterUserId: "owner-1",
    endpointPolicy: "CURRENT_LOCATION_PICKUP",
    audience: { scope: "GLOBAL" },
    pickupLocation: { label: "Private address", latitude: 36, longitude: 10 },
  };
  const requestedUrls = [];
  let canManage = true;
  globalThis.fetch = async (input) => {
    const url = String(input);
    requestedUrls.push(url);
    if (url.endsWith("/responses/me")) {
      return Response.json({ response: null, canRespond: false });
    }
    if (url.includes("/responses?")) {
      return Response.json({ items: [], nextCursor: null });
    }
    if (url.includes("/manage") && !canManage) {
      return Response.json({ error: { code: "RIDE_REQUEST_MANAGE_FORBIDDEN" } }, { status: 403 });
    }
    const body = url.includes("/manage") ? ownerRequest : publicRequest;
    return new Response(JSON.stringify(body), { headers: { "content-type": "application/json" } });
  };
  const view = render(
    React.createElement(
      HoomaFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(
        MemoryRouter,
        { initialEntries: ["/rides/requests/request-1"] },
        React.createElement(RideRequestDetailPage, { requestId: "request-1" }),
      ),
    ),
  );
  try {
    await view.findByText("Private pickup: Private address");
    const pickupRegion = await view.findByRole("region", {
      name: "Map showing Private pickup point",
    });
    // The region can render before the deferred viewer's map initialization effect.
    // Bind to its own live renderer, not an earlier picker's entry in the shared harness.
    const privateMap = await waitFor(() => {
      const map = maps.find(
        (candidate) => candidate.getContainer() === pickupRegion && !candidate.removed,
      );
      assert.ok(map, "Private pickup renderer must be initialized");
      return map;
    });
    assert.deepEqual(privateMap.options.center, [10, 36]);
    assert.ok(privateMap.options.style.sources.openstreetmap);
    assert.ok(requestedUrls.some((url) => url.endsWith("/api/v1/rides/requests/request-1/manage")));
    assert.ok(view.getByText("Edit request"));
    assert.equal(view.queryByText("Mark matched"), null);
    canManage = false;
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    try {
      fireEvent(document, new window.Event("visibilitychange"));
      await waitFor(() => assert.equal(privateMap.removed, true));
      assert.equal(view.queryByText("Private pickup: Private address"), null);
      assert.equal(view.queryByRole("region", { name: "Map showing Private pickup point" }), null);
    } finally {
      delete document.visibilityState;
    }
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
      initialLabel: "Point 0, 0",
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
    act(() =>
      success({ coords: { latitude: 50, longitude: 20, accuracy: 12 }, timestamp: Date.now() }),
    );
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "Point 36, 10" },
    });
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 36, longitude: 10, label: "Point 36, 10" });
    fireEvent.click(view.getByText("Use current location"));
    act(() => failure({ code: 1 }));
    await waitFor(() => assert.match(view.getByRole("alert").textContent, /Unable to read/));
    fireEvent.click(view.getByText("Use current location"));
    act(() =>
      success({ coords: { latitude: 35, longitude: 9, accuracy: 12 }, timestamp: Date.now() }),
    );
    fireEvent.change(view.getByLabelText("Location description"), {
      target: { value: "Point 35, 9" },
    });
    await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
    fireEvent.click(view.getByText("Confirm location"));
    assert.deepEqual(confirmed.pop(), { latitude: 35, longitude: 9, label: "Point 35, 9" });
    fireEvent.click(view.getByText("Use current location"));
    view.unmount();
    act(() =>
      success({ coords: { latitude: 40, longitude: 12, accuracy: 12 }, timestamp: Date.now() }),
    );
    assert.equal(confirmed.length, 0);
  } finally {
    cleanup();
  }
});

test("picker remains cancellable without GPS or a working map", async () => {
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
  try {
    fireEvent.click(view.getByText("Use current location"));
    await waitFor(() => assert.match(view.getByRole("alert").textContent, /not available/));
    act(() => maps.at(-1).handlers.error());
    assert.ok(view.getByText("Map unavailable. You can still search for an address or use GPS."));
    cleanup();
    constructorFails = true;
    view = render(React.createElement(OsmLocationPicker, props));
    assert.match(view.getByRole("alert").textContent, /Map unavailable/);
    assert.equal(view.getByText("Select map center").disabled, true);
    fireEvent.click(view.getByText("Use current location"));
    assert.ok(view.getByText(/Map unavailable/));
    await view.findByText(/Current location is not available/);
    fireEvent.click(view.getByText("Cancel"));
    assert.equal(cancelled, 1);
  } finally {
    constructorFails = false;
    cleanup();
  }
});

test("the Ride destination takes a tapped point at once and drops it when the address text changes", async () => {
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async (input) =>
    new Response(
      JSON.stringify(
        String(input).includes("/geolocation/reverse")
          ? {
              label: "Selected address",
              latitude: 36,
              longitude: 10,
              external: {
                provider: "openstreetmap",
                names: {},
                address: { locality: "Tunis", countryCode: "TN" },
              },
            }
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
    fireEvent.click(view.getByRole("button", { name: "MAP" }));
    await view.findByRole("button", { name: "Hide map" });
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10, lat: 36 } }));
    assert.deepEqual(destination.customDestinationLocation, { latitude: 36, longitude: 10 });
    assert.equal(destination.customDestinationLabel, "Venue", "a typed name stays");
    await view.findByText("Tunis, Tunisia");
    assert.equal(
      destination.customDestinationLabel,
      "Venue",
      "the resolved area does not replace the chosen name",
    );
    fireEvent.change(view.getByLabelText("Address or approved place"), {
      target: { value: "Another address" },
    });
    assert.equal(destination.customDestinationLocation, null);
    assert.equal(view.queryByText("Tunis, Tunisia"), null);
    fireEvent.click(view.getByRole("button", { name: "Hide map" }));
    assert.equal(maps.at(-1).removed, true);
    assert.equal(destination.customDestinationLabel, "Another address");
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});

function offerFixture(status = "OPEN") {
  const timestamp = new Date(Date.now() + 60 * 60_000).toISOString();
  const offer = {
    id: "offer-private-refresh",
    context: "GENERAL",
    status,
    destination: { type: "CUSTOM", label: "Test destination" },
    originAreaLabel: "Test area",
    departureAt: timestamp,
    totalSeats: 2,
    availableSeats: 1,
    compensationTerms: { type: "FREE" },
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const participation = {
    id: "participation-private-refresh",
    rideOfferId: offer.id,
    passengerUserId: "passenger-private-refresh",
    seatCount: 1,
    status: status === "OPEN" ? "ACCEPTED" : "CANCELLED",
    requestedAt: new Date().toISOString(),
    respondedAt: new Date().toISOString(),
    cancelledAt: null,
    completedAt: null,
    passenger: { displayName: "Passenger", username: "passenger", photoUrl: null },
  };
  return { offer, participation };
}

test("Ride detail keeps its selected driver editor and open picker mounted through background refresh", async () => {
  const previousFetch = globalThis.fetch;
  const { offer, participation } = offerFixture();
  const savedPoint = {
    id: "meeting-point-private-refresh",
    participationId: participation.id,
    label: "Saved meeting point",
    latitude: 36.8,
    longitude: 10.2,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/history"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/participations/me"))
      return Response.json(
        { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/manage"))
      return Response.json({ ...offer, driverUserId: "driver", participations: [participation] });
    if (url.endsWith("/origin"))
      return Response.json({ label: "Driver origin", latitude: 36.7, longitude: 10.1 });
    if (url.endsWith("/meeting-point")) return Response.json(savedPoint);
    if (url.includes("/meeting-point/map")) return new Response(new Blob(["map"]));
    if (url.endsWith(`/${offer.id}`)) return Response.json(offer);
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  };
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideOfferDetailPage, { offerId: offer.id }),
    ),
  );
  try {
    await waitFor(() =>
      assert.equal(view.getByLabelText("Accepted passenger").value, participation.id),
    );
    await waitFor(() => assert.ok(view.getByText("Saved: Saved meeting point")));
    fireEvent.click(view.getByText("Change private meeting point"));
    await waitFor(() => assert.ok(view.getByText("Confirm location")));
    fireEvent.click(view.getByText("Clear private location"));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() =>
      assert.equal(view.getByLabelText("Accepted passenger").value, participation.id),
    );
    assert.ok(view.getByText("Confirm location"));
    assert.ok(view.getByText("Private meeting point: not selected"));
    assert.ok(view.getByText("Saved: Saved meeting point"));
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride detail preserves a newer meeting-point draft through save readback and background refresh", async () => {
  const previousFetch = globalThis.fetch;
  const { offer, participation } = offerFixture();
  const point = (label, latitude, longitude) => ({
    id: `point-${label.toLowerCase().replaceAll(" ", "-")}`,
    participationId: participation.id,
    label,
    latitude,
    longitude,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  let savedPoint = point("Existing location", 36.7, 10.1);
  let resolveFirstSave;
  let saveCount = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/history"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/participations/me"))
      return Response.json(
        { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/manage"))
      return Response.json({ ...offer, driverUserId: "driver", participations: [participation] });
    if (url.endsWith("/origin")) return Response.json(null);
    if (url.endsWith("/locations/search")) {
      const { query } = JSON.parse(init.body);
      return Response.json([
        { label: query, latitude: query === "Location A" ? 36.8 : 36.9, longitude: 10.2 },
      ]);
    }
    if (url.endsWith("/meeting-point") && init.method === "PUT") {
      const body = JSON.parse(init.body);
      saveCount++;
      const nextPoint = point(body.label, body.latitude, body.longitude);
      if (saveCount === 1)
        return new Promise((resolve) => {
          resolveFirstSave = () => {
            savedPoint = nextPoint;
            resolve(Response.json(nextPoint));
          };
        });
      savedPoint = nextPoint;
      return Response.json(nextPoint);
    }
    if (url.endsWith("/meeting-point")) return Response.json(savedPoint);
    if (url.includes("/meeting-point/map"))
      return new Response(new Blob(["map"]), { headers: { "content-type": "image/png" } });
    if (url.endsWith(`/${offer.id}`)) return Response.json(offer);
    throw new Error(`Unexpected Ride meeting-point request: ${url}`);
  };
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideOfferDetailPage, { offerId: offer.id }),
    ),
  );
  async function chooseLocation(label) {
    fireEvent.click(view.getByText("Change private meeting point"));
    await waitFor(() => assert.ok(view.getByLabelText("Address or place")));
    fireEvent.change(view.getByLabelText("Address or place"), { target: { value: label } });
    fireEvent.click(view.getByRole("button", { name: "Search" }));
    await waitFor(() => assert.ok(view.getByRole("button", { name: label })));
    fireEvent.click(view.getByRole("button", { name: label }));
    fireEvent.click(view.getByText("Confirm location"));
  }
  try {
    await waitFor(() => assert.ok(view.getByText("Saved: Existing location")));
    await chooseLocation("Location A");
    fireEvent.click(view.getByText("Save meeting point"));
    await waitFor(() => assert.equal(typeof resolveFirstSave, "function"));

    await chooseLocation("Location B");
    assert.ok(view.getByText("Private meeting point: Location B"));
    await act(async () => resolveFirstSave());
    await waitFor(() => assert.ok(view.getByText("Saved: Location A")));

    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.ok(view.getByText("Saved: Location A")));
    assert.ok(view.getByText("Private meeting point: Location B"));

    fireEvent.click(view.getByText("Save meeting point"));
    await waitFor(() => assert.equal(saveCount, 2));
    await waitFor(() => assert.ok(view.getByText("Saved: Location B")));
    assert.ok(view.getByText("Private meeting point: Location B"));
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride detail ignores an obsolete denied Offer refresh after current driver access loads", async () => {
  const previousFetch = globalThis.fetch;
  const { offer, participation } = offerFixture();
  let resolveFirstPublicRead;
  let publicReadCount = 0;
  let manageReadCount = 0;
  const firstPublicRead = new Promise((resolve) => (resolveFirstPublicRead = resolve));
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/history"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/participations/me"))
      return Response.json(
        { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/manage")) {
      manageReadCount++;
      if (manageReadCount === 1)
        return Response.json(
          { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
          { status: 404 },
        );
      return Response.json({ ...offer, driverUserId: "driver", participations: [participation] });
    }
    if (url.endsWith("/origin")) return Response.json(null);
    if (url.endsWith("/meeting-point"))
      return Response.json({
        id: "current-meeting-point",
        participationId: participation.id,
        label: "Authorized meeting point",
        latitude: 36.8,
        longitude: 10.2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
    if (url.includes("/meeting-point/map")) return new Response(new Blob(["map"]));
    if (url.endsWith(`/${offer.id}`)) {
      publicReadCount++;
      return publicReadCount === 1 ? firstPublicRead : Response.json(offer);
    }
    throw new Error(`Unexpected Ride authorization request: ${url}`);
  };
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideOfferDetailPage, { offerId: offer.id }),
    ),
  );
  try {
    await waitFor(() => assert.equal(publicReadCount, 1));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.ok(view.getByText("Save meeting point")));
    resolveFirstPublicRead(Response.json(offer));
    await act(async () => Promise.resolve());
    assert.ok(view.getByText("Save meeting point"));
    assert.equal(view.getByLabelText("Accepted passenger").value, participation.id);
    assert.ok(view.getByText("Saved: Authorized meeting point"));
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride detail discards a delayed private meeting-point response after refreshed authorization is revoked", async () => {
  const previousFetch = globalThis.fetch;
  const { offer, participation } = offerFixture();
  let refreshCount = 0;
  let resolvePrivateRead;
  let privateReadStarted;
  const privateReadStartedPromise = new Promise((resolve) => (privateReadStarted = resolve));
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/history"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/participations/me"))
      return Response.json(
        { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/manage")) {
      const closed = refreshCount > 1;
      const closedOffer = closed ? { ...offer, status: "CANCELLED" } : offer;
      const closedParticipation = closed
        ? { ...participation, status: "CANCELLED" }
        : participation;
      return Response.json({
        ...closedOffer,
        driverUserId: "driver",
        participations: closed ? [] : [closedParticipation],
      });
    }
    if (url.endsWith("/origin"))
      return Response.json({ label: "Driver origin", latitude: 36.7, longitude: 10.1 });
    if (url.endsWith("/meeting-point")) {
      privateReadStarted();
      return new Promise((resolve) => (resolvePrivateRead = resolve));
    }
    if (url.includes("/meeting-point/map")) return new Response(new Blob(["map"]));
    if (url.endsWith(`/${offer.id}`)) {
      refreshCount++;
      if (refreshCount > 1)
        return Response.json(
          { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
          { status: 404 },
        );
      return Response.json(offer);
    }
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  };
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideOfferDetailPage, { offerId: offer.id }),
    ),
  );
  try {
    await privateReadStartedPromise;
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() =>
      assert.ok(view.getByText("This Ride is closed. Authorized history remains available.")),
    );
    resolvePrivateRead(
      Response.json({
        id: "meeting-point-private-refresh",
        participationId: participation.id,
        label: "Revoked secret location",
        latitude: 36.8,
        longitude: 10.2,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      }),
    );
    await act(async () => Promise.resolve());
    assert.equal(view.queryByText(/Revoked secret location/), null);
    assert.equal(view.queryByText("Save meeting point"), null);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride detail discards delayed private save and removes the private MapLibre map after Offer closure", async () => {
  const previousFetch = globalThis.fetch;
  const mapsBefore = maps.length;
  const { offer, participation } = offerFixture();
  const savedPoint = {
    id: "meeting-point-delayed-save",
    participationId: participation.id,
    label: "Saved before refresh",
    latitude: 36.8,
    longitude: 10.2,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  let offerReads = 0;
  let resolveSave;
  let mapEndpointCalls = 0;
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input);
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/history"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/participations/me"))
      return Response.json(
        { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/manage"))
      return Response.json({
        ...offer,
        status: offerReads > 1 ? "CANCELLED" : "OPEN",
        driverUserId: "driver",
        participations: offerReads > 1 ? [] : [participation],
      });
    if (url.endsWith("/origin"))
      return Response.json({ label: "Driver origin", latitude: 36.7, longitude: 10.1 });
    if (url.endsWith("/meeting-point") && init.method === "PUT")
      return new Promise((resolve) => (resolveSave = resolve));
    if (url.endsWith("/meeting-point")) return Response.json(savedPoint);
    if (url.includes("/meeting-point/map")) {
      mapEndpointCalls++;
      return new Response("Unexpected legacy private map endpoint", { status: 500 });
    }
    if (url.endsWith(`/${offer.id}`)) {
      offerReads++;
      if (offerReads > 1)
        return Response.json(
          { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
          { status: 404 },
        );
      return Response.json(offer);
    }
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  };
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideOfferDetailPage, { offerId: offer.id }),
    ),
  );
  try {
    await waitFor(() => assert.ok(view.getByText("Saved: Saved before refresh")));
    await waitFor(() => assert.equal(maps.length, mapsBefore + 1));
    const privateMap = maps.at(-1);
    fireEvent.click(view.getByText("Save meeting point"));
    await waitFor(() => assert.equal(typeof resolveSave, "function"));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() =>
      assert.ok(view.getByText("This Ride is closed. Authorized history remains available.")),
    );
    resolveSave(Response.json({ ...savedPoint, label: "Late saved private point" }));
    await act(async () => Promise.resolve());
    assert.equal(view.queryByText("Late saved private point"), null);
    assert.equal(view.queryByAltText(/Private meeting point preview/), null);
    assert.equal(view.queryByText("Save meeting point"), null);
    assert.equal(privateMap.removed, true);
    assert.equal(mapEndpointCalls, 0);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride detail driver actions match status, cutoff, and available seat capacity", async () => {
  const previousFetch = globalThis.fetch;
  const { offer, participation } = offerFixture();
  const savedPoint = {
    id: "meeting-point-action-check",
    participationId: participation.id,
    label: "Authorized meeting point",
    latitude: 36.8,
    longitude: 10.2,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  let status = "OPEN";
  let departureAt = offer.departureAt;
  let participationStatus = "REQUESTED";
  let seatCount = 2;
  let passenger = false;
  let failOwnerRead = false;
  let calls = 0;
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    const currentOffer = { ...offer, status, departureAt };
    const currentParticipation = { ...participation, status: participationStatus, seatCount };
    if (url.endsWith(`/participations/${participation.id}/cancel`) && init?.method === "POST") {
      calls++;
      participationStatus = "CANCELLED";
      return Response.json({ ...currentParticipation, status: participationStatus });
    }
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/history"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/participations/me") && passenger) return Response.json(currentParticipation);
    if (url.endsWith("/participations/me"))
      return Response.json(
        { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/manage") && (passenger || failOwnerRead))
      return Response.json(
        { error: { code: "RIDE_OFFER_MANAGE_FORBIDDEN", message: "Owner access unavailable" } },
        { status: failOwnerRead ? 503 : 403 },
      );
    if (url.endsWith("/manage"))
      return Response.json({
        ...currentOffer,
        driverUserId: "driver",
        participations: [currentParticipation],
      });
    if (url.endsWith("/origin"))
      return Response.json({ label: "Driver origin", latitude: 36.7, longitude: 10.1 });
    if (url.endsWith("/meeting-point")) return Response.json(savedPoint);
    if (url.includes("/meeting-point/map")) return new Response(new Blob(["map"]));
    if (url.endsWith(`/${offer.id}`)) {
      if (status === "DEPARTED" || Date.parse(departureAt) <= Date.now())
        return Response.json(
          { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
          { status: 404 },
        );
      return Response.json(currentOffer);
    }
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  };
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  const mount = () =>
    render(
      React.createElement(
        RoutedFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(RideOfferDetailPage, { offerId: offer.id }),
      ),
    );
  try {
    let view = mount();
    await waitFor(() => assert.ok(view.getByText("Participation requests")));
    assert.equal(view.queryByText("Accept"), null);
    assert.ok(view.getByText("Reject"));
    assert.ok(view.getByText("Confirm departure"));
    cleanup();

    status = "OPEN";
    departureAt = new Date(Date.now() - 60_000).toISOString();
    participationStatus = "ACCEPTED";
    view = mount();
    await waitFor(() =>
      assert.ok(view.getByText("Meeting points are read-only after departure or offer closure.")),
    );
    assert.equal(view.queryByText("Save meeting point") === null, true);
    // Past pickup time only bookings close; the Offer is not called closed while it still has a seat.
    assert.ok(view.getByText("New bookings are closed."));
    // An accepted seat keeps the Offer open past pickup: the driver confirms departure or cancels.
    assert.ok(view.getByText("Confirm departure"));
    assert.ok(view.getByText("Cancel Ride offer"));
    cleanup();

    // Past pickup time an Offer with no accepted seat is left to expire: no departure or cancel action.
    participationStatus = "REQUESTED";
    view = mount();
    await waitFor(() => assert.ok(view.getByText("Participation requests")));
    assert.equal(view.queryByText("Confirm departure") === null, true);
    assert.equal(view.queryByText("Cancel Ride offer") === null, true);
    cleanup();

    status = "DEPARTED";
    participationStatus = "ACCEPTED";
    departureAt = new Date(Date.now() - 60_000).toISOString();
    view = mount();
    await waitFor(() => assert.ok(view.getByText("Saved: Authorized meeting point")));
    assert.equal(view.queryByText("Save meeting point"), null);
    assert.ok(view.getByText("Ride underway. New bookings are closed."));
    assert.ok(view.getByText("Mark Ride completed"));
    fireEvent.click(view.getByRole("button", { name: "Remove" }));
    await waitFor(() => assert.ok(view.getByText("Cancelled")));
    assert.equal(view.queryByRole("button", { name: "Remove" }) === null, true);
    assert.equal(calls, 1);
    cleanup();

    status = "OPEN";
    departureAt = offer.departureAt;
    participationStatus = "ACCEPTED";
    passenger = true;
    failOwnerRead = true;
    view = mount();
    await waitFor(() => assert.ok(view.getByRole("alert")));
    assert.ok(view.getByRole("heading", { name: "Test destination" }));
    await waitFor(() => assert.ok(view.getByText("Authorized meeting point")));
    fireEvent.click(view.getByRole("button", { name: "Cancel" }));
    // A cancelled seat is no longer a live request (O38): the passenger gets the notice, not a CANCELLED panel.
    await waitFor(() => assert.ok(view.getByText("Participation cancelled.")));
    await waitFor(() => assert.ok(view.queryByText("Authorized meeting point") === null));
    assert.equal(view.queryByText("Cancelled") === null, true);
    assert.equal(view.queryByRole("button", { name: "Cancel" }) === null, true);
    assert.equal(calls, 2);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride Offers retains loaded cursor pages during automatic lifecycle refresh", async () => {
  const previousFetch = globalThis.fetch;
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const rows = Array.from({ length: 32 }, (_, index) => ({
    id: `ride-offer-page-${index + 1}`,
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: `Destination ${index + 1}` },
    originAreaLabel: "Test area",
    departureAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    totalSeats: 2,
    availableSeats: 2,
    compensationTerms: { type: "FREE" },
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
  let secondPageReads = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rides/offers")) {
      if (url.searchParams.get("cursor")) {
        secondPageReads++;
        return Response.json({
          items: secondPageReads === 1 ? rows.slice(30) : rows.slice(30, 31),
          nextCursor: null,
        });
      }
      return Response.json({ items: rows.slice(0, 30), nextCursor: "cursor-page-two" });
    }
    return Response.json({});
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideOffersPage),
    ),
  );
  try {
    await waitFor(() => assert.ok(view.getByText("Load more offers")));
    fireEvent.click(view.getByText("Load more offers"));
    await waitFor(() => assert.ok(view.getByText("Destination 31")));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.ok(view.getByText("Destination 31")));
    assert.equal(view.container.querySelectorAll(".ride-trip-card").length, 31);
    assert.equal(view.queryByText("Destination 32"), null);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride Requests retains its second cursor page and removes records no longer returned on refresh", async () => {
  const previousFetch = globalThis.fetch;
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const rows = Array.from({ length: 32 }, (_, index) => ({
    id: `ride-request-page-${index + 1}`,
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: `Request ${index + 1}` },
    pickupAreaLabel: "Pickup area",
    desiredDepartureAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: new Date(Date.now() + 120 * 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
  let secondPageReads = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rides/requests")) {
      if (url.searchParams.get("cursor")) {
        secondPageReads++;
        return Response.json({
          items: secondPageReads === 1 ? rows.slice(30) : rows.slice(30, 31),
          nextCursor: null,
        });
      }
      return Response.json({ items: rows.slice(0, 30), nextCursor: "cursor-request-two" });
    }
    return Response.json({});
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideRequestsPage),
    ),
  );
  try {
    await waitFor(() => assert.ok(view.getByText("Load more requests")));
    fireEvent.click(view.getByText("Load more requests"));
    await waitFor(() => assert.ok(view.getByText("Request 31")));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.ok(view.getByText("Request 31")));
    assert.equal(view.container.querySelectorAll(".ride-trip-card").length, 31);
    assert.equal(view.queryByText("Request 32"), null);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride Offers reconcile a Load more request that overlaps automatic refresh", async () => {
  const previousFetch = globalThis.fetch;
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const rows = Array.from({ length: 32 }, (_, index) => ({
    id: `ride-offer-overlap-${index + 1}`,
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: `Overlap destination ${index + 1}` },
    originAreaLabel: "Test area",
    departureAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    totalSeats: 2,
    availableSeats: 2,
    compensationTerms: { type: "FREE" },
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
  let signalFirstPageTwo;
  let releaseFirstPageTwo;
  const firstPageTwoStarted = new Promise((resolve) => {
    signalFirstPageTwo = resolve;
  });
  const firstPageTwoGate = new Promise((resolve) => {
    releaseFirstPageTwo = resolve;
  });
  let pageTwoReads = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rides/offers")) {
      if (url.searchParams.get("cursor")) {
        pageTwoReads++;
        if (pageTwoReads === 1) {
          signalFirstPageTwo();
          await firstPageTwoGate;
          return Response.json({ items: rows.slice(30), nextCursor: null });
        }
        return Response.json({ items: rows.slice(30, 31), nextCursor: null });
      }
      return Response.json({ items: rows.slice(0, 30), nextCursor: "cursor-overlap-two" });
    }
    return Response.json({});
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideOffersPage),
    ),
  );
  try {
    await waitFor(() => assert.ok(view.getByText("Load more offers")));
    fireEvent.click(view.getByText("Load more offers"));
    await firstPageTwoStarted;
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.equal(pageTwoReads, 2));
    await waitFor(() =>
      assert.equal(view.container.querySelectorAll(".ride-trip-card").length, 31),
    );
    releaseFirstPageTwo();
    await waitFor(() => assert.equal(view.queryByText("Overlap destination 32"), null));
    assert.equal(view.container.querySelectorAll(".ride-trip-card").length, 31);
    assert.equal(view.queryByText("Load more offers"), null);
  } finally {
    releaseFirstPageTwo();
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride Requests reconcile a Load more request that overlaps automatic refresh", async () => {
  const previousFetch = globalThis.fetch;
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  const rows = Array.from({ length: 32 }, (_, index) => ({
    id: `ride-request-overlap-${index + 1}`,
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: `Overlap request ${index + 1}` },
    pickupAreaLabel: "Pickup area",
    desiredDepartureAt: new Date(Date.now() + 60 * 60_000).toISOString(),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: new Date(Date.now() + 120 * 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }));
  let signalFirstPageTwo;
  let releaseFirstPageTwo;
  const firstPageTwoStarted = new Promise((resolve) => {
    signalFirstPageTwo = resolve;
  });
  const firstPageTwoGate = new Promise((resolve) => {
    releaseFirstPageTwo = resolve;
  });
  let pageTwoReads = 0;
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rides/requests")) {
      if (url.searchParams.get("cursor")) {
        pageTwoReads++;
        if (pageTwoReads === 1) {
          signalFirstPageTwo();
          await firstPageTwoGate;
          return Response.json({ items: rows.slice(30), nextCursor: null });
        }
        return Response.json({ items: rows.slice(30, 31), nextCursor: null });
      }
      return Response.json({ items: rows.slice(0, 30), nextCursor: "cursor-overlap-two" });
    }
    return Response.json({});
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideRequestsPage),
    ),
  );
  try {
    await waitFor(() => assert.ok(view.getByText("Load more requests")));
    fireEvent.click(view.getByText("Load more requests"));
    await firstPageTwoStarted;
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.equal(pageTwoReads, 2));
    await waitFor(() =>
      assert.equal(view.container.querySelectorAll(".ride-trip-card").length, 31),
    );
    releaseFirstPageTwo();
    await waitFor(() => assert.equal(view.queryByText("Overlap request 32"), null));
    assert.equal(view.container.querySelectorAll(".ride-trip-card").length, 31);
    assert.equal(view.queryByText("Load more requests"), null);
  } finally {
    releaseFirstPageTwo();
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("Ride gateway refresh removes inactive previews and retains its Matchday filter", async () => {
  const previousFetch = globalThis.fetch;
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  let offerReads = 0;
  const { offer } = offerFixture();
  const elsewhere = [];
  const soon = new Date(Date.now() + 60 * 60_000).toISOString();
  const seatWanted = {
    id: "seat-wanted",
    context: "MATCHDAY",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Seat wanted here" },
    pickupAreaLabel: "Lac 2",
    desiredDepartureAt: soon,
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: soon,
    createdAt: soon,
    updatedAt: soon,
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rides/offers")) {
      assert.equal(url.searchParams.get("context"), "MATCHDAY");
      offerReads++;
      return Response.json({ items: offerReads === 1 ? [offer] : [], nextCursor: null });
    }
    elsewhere.push(url.pathname);
    if (url.pathname.endsWith("/rides/requests"))
      return Response.json({ items: [seatWanted], nextCursor: null });
    return Response.json({});
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideGatewayPage, { context: "MATCHDAY" }),
    ),
  );
  try {
    await waitFor(() => assert.equal(view.container.querySelectorAll(".ride-trip-card").length, 1));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.ok(view.getByText("No public Ride offers are available yet.")));
    assert.ok(offerReads >= 2);
    // The requests are read only once their own tab is chosen.
    const requestsPath = "/api/public/v1/rides/requests";
    assert.equal(elsewhere.includes(requestsPath), false);
    const link = () => view.getByRole("link", { name: "View all" }).getAttribute("href");
    assert.equal(link(), "/rides/offers?context=MATCHDAY");
    fireEvent.click(view.getByRole("tab", { name: "Looking for a seat" }));
    await waitFor(() => assert.ok(view.getByText("Seat wanted here")));
    assert.equal(link(), "/rides/requests?context=MATCHDAY");
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("recent Ride request preview refresh leaves the creation form draft intact", async () => {
  const previousFetch = globalThis.fetch;
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  let requestReads = 0;
  const request = {
    id: "request-preview-refresh",
    context: "MATCHDAY",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Preview destination" },
    pickupAreaLabel: "Pickup area",
    desiredDepartureAt: new Date(Date.now() + 90 * 60_000).toISOString(),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt: new Date(Date.now() + 120 * 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rides/requests")) {
      requestReads++;
      return Response.json({ items: requestReads === 1 ? [request] : [], nextCursor: null });
    }
    if (url.pathname.endsWith("/auth/session"))
      return Response.json(
        { error: { code: "AUTH_REQUIRED", message: "Sign in required" } },
        { status: 401 },
      );
    return Response.json({});
  };
  await (await import("@hooma/ui/i18n")).prepareInterfaceOverlay("play", "en");
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideRequestCreatePage),
    ),
  );
  try {
    const note = view.getByLabelText("Note");
    fireEvent.change(note, { target: { value: "Preserve this creation draft" } });
    await waitFor(() => assert.ok(view.getByText("Preview destination")));
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.ok(view.getByText("No public Ride requests yet.")));
    assert.equal(note.value, "Preserve this creation draft");
    assert.ok(requestReads >= 2);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("My Rides refresh updates lifecycle state while preserving loaded history pages", async () => {
  const previousFetch = globalThis.fetch;
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  let firstPageReads = 0;
  let offerCursorReads = 0;
  let signalOfferCursor;
  let releaseOfferCursor;
  const offerCursorStarted = new Promise((resolve) => {
    signalOfferCursor = resolve;
  });
  const offerCursorGate = new Promise((resolve) => {
    releaseOfferCursor = resolve;
  });
  const timestamp = new Date().toISOString();
  const makeOffer = (id, status) => ({
    id,
    context: "GENERAL",
    status,
    destination: { type: "CUSTOM", label: id },
    originAreaLabel: "Test area",
    departureAt: new Date(Date.now() - 60_000).toISOString(),
    totalSeats: 2,
    availableSeats: 1,
    compensationTerms: { type: "FREE" },
    vehicleMake: null,
    vehicleModel: null,
    vehicleColor: null,
    note: null,
    hasVehiclePhoto: false,
    waypoints: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    participationCount: 0,
  });
  const makeRequest = (status, expiresAt) => ({
    id: "mine-request-lifecycle",
    context: "GENERAL",
    status,
    destination: { type: "CUSTOM", label: "Mine request" },
    pickupAreaLabel: "Pickup area",
    desiredDepartureAt: timestamp,
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: null,
    expiresAt,
    createdAt: timestamp,
    updatedAt: timestamp,
    requesterUserId: "requester",
    audience: { scope: "GLOBAL" },
  });
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rides/mine/responses")) {
      return Response.json({ items: [], nextCursor: null });
    }
    if (url.pathname.endsWith("/rides/mine") && url.searchParams.get("selection") === "active") {
      // The Active Ride entry point; not one of the page reads this test counts.
      return Response.json({
        offers: { items: [], nextCursor: null },
        requests: { items: [], nextCursor: null },
        participations: { items: [], nextCursor: null },
      });
    }
    if (url.pathname.endsWith("/rides/mine")) {
      const offerCursor = url.searchParams.get("offerCursor");
      if (offerCursor) {
        offerCursorReads++;
        const firstRead = offerCursorReads === 1;
        if (firstRead) {
          signalOfferCursor();
          await offerCursorGate;
        }
        return Response.json({
          offers: {
            items: [makeOffer("mine-offer-two", firstRead ? "OPEN" : "EXPIRED")],
            nextCursor: null,
          },
          requests: { items: [], nextCursor: null },
          participations: { items: [], nextCursor: null },
        });
      }
      firstPageReads++;
      const refreshed = firstPageReads > 1;
      return Response.json({
        offers: {
          items: [makeOffer("mine-offer-one", refreshed ? "EXPIRED" : "OPEN")],
          nextCursor: "offer-cursor-two",
        },
        requests: {
          items: [
            makeRequest(
              refreshed ? "EXPIRED" : "OPEN",
              refreshed
                ? new Date(Date.now() - 60_000).toISOString()
                : new Date(Date.now() + 60_000).toISOString(),
            ),
          ],
          nextCursor: null,
        },
        participations: { items: [], nextCursor: null },
      });
    }
    return Response.json({});
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideMinePage),
    ),
  );
  try {
    fireEvent.click(view.getByRole("tab", { name: /My Offers/ }));
    await waitFor(() => assert.ok(view.getByText("mine-offer-one")));
    fireEvent.click(view.getByText("Load more Ride history"));
    await offerCursorStarted;
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => assert.equal(offerCursorReads, 2));
    await waitFor(() =>
      assert.equal((view.container.textContent.match(/Expired/g) ?? []).length, 2),
    );
    assert.ok(view.getByText("mine-offer-one"));
    assert.ok(view.getByText("mine-offer-two"));
    releaseOfferCursor();
    await waitFor(() =>
      assert.equal((view.container.textContent.match(/Expired/g) ?? []).length, 2),
    );
    // The request category keeps its refreshed lifecycle state without being reloaded on selection.
    fireEvent.click(view.getByRole("tab", { name: /My Requests/ }));
    assert.ok(view.getByText("Mine request"));
    assert.equal((view.container.textContent.match(/Expired/g) ?? []).length, 1);
    assert.equal(view.queryByText("Edit request"), null);
  } finally {
    releaseOfferCursor();
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});

test("direct Ride Request editing is locked when an OPEN record has expired by time", async () => {
  const previousFetch = globalThis.fetch;
  const request = {
    id: "expired-request-edit",
    context: "GENERAL",
    status: "OPEN",
    destination: { type: "CUSTOM", label: "Expired destination" },
    pickupAreaLabel: "Pickup area",
    pickupLocation: null,
    desiredDepartureAt: new Date(Date.now() + 60_000).toISOString(),
    passengerCount: 1,
    compensationTerms: { type: "FREE" },
    note: "Historical note",
    expiresAt: new Date(Date.now() - 60_000).toISOString(),
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    requesterUserId: "requester",
    audience: { scope: "GLOBAL" },
    customDestinationLocation: null,
  };
  globalThis.fetch = async (input) => {
    const url = String(input);
    if (url.endsWith("/requests/expired-request-edit/manage")) return Response.json(request);
    if (url.endsWith("/auth/session"))
      return Response.json(
        { error: { code: "AUTH_REQUIRED", message: "Sign in required" } },
        { status: 401 },
      );
    return Response.json({});
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      { transport: { baseUrl: "http://localhost" } },
      React.createElement(RideRequestCreatePage, { requestId: request.id }),
    ),
  );
  try {
    await waitFor(() => assert.ok(view.getByText("This Ride request is open and is read-only.")));
    assert.equal(view.queryByText("Save Ride request"), null);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
  }
});

test("a private stadium point opens with an empty search, and moving its pin clears the stale description", async () => {
  let searchCalls = 0;
  const confirmed = [];
  let cancelled = 0;
  const saved = { latitude: 36.8065, longitude: 10.1815 };
  const view = render(
    React.createElement(OsmLocationPicker, {
      initial: saved,
      initialLabel: "Stade Olympique, Gate 4",
      prefillSearch: false,
      preserveLabelOnMove: false,
      searchLocations: async () => {
        searchCalls++;
        return [];
      },
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel: () => cancelled++,
    }),
  );
  try {
    // The saved description shows as the point description, while the search starts empty and sends nothing.
    assert.equal(view.getByLabelText("Address or place").value, "");
    assert.equal(view.getByLabelText("Location description").value, "Stade Olympique, Gate 4");
    assert.equal(searchCalls, 0, "opening the private picker sends no lookup");

    // Moving the pin without a new description clears the stale label and blocks confirmation.
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10.3, lat: 36.9 } }));
    assert.equal(view.getByLabelText("Location description").value, "");
    assert.equal(view.getByText("Confirm location").disabled, true);

    // Cancel leaves the caller's saved point untouched.
    fireEvent.click(view.getByText("Cancel"));
    assert.equal(cancelled, 1);
    assert.deepEqual(confirmed, []);
  } finally {
    cleanup();
  }

  const second = render(
    React.createElement(OsmLocationPicker, {
      initial: saved,
      initialLabel: "Stade Olympique, Gate 4",
      prefillSearch: false,
      preserveLabelOnMove: false,
      searchLocations: async () => [],
      onConfirm: (point, label) => confirmed.push({ ...point, label }),
      onCancel() {},
    }),
  );
  try {
    act(() => maps.at(-1).handlers.click({ lngLat: { lng: 10.3, lat: 36.9 } }));
    fireEvent.change(second.getByLabelText("Location description"), {
      target: { value: "Stade Gate 9" },
    });
    await waitFor(() => assert.equal(second.getByText("Confirm location").disabled, false));
    fireEvent.click(second.getByText("Confirm location"));
    // The new point and its own description are confirmed together.
    assert.deepEqual(confirmed, [{ latitude: 36.9, longitude: 10.3, label: "Stade Gate 9" }]);
  } finally {
    cleanup();
  }
});

async function renderSignedOutOffer(options) {
  const previousFetch = globalThis.fetch;
  const { offer } = offerFixture();
  const saved = { ...offer, availableSeats: options.availableSeats ?? 1 };
  const writes = [];
  const reads = { manage: 0 };
  const unauthorized = () =>
    Response.json({ error: { code: "AUTH_REQUIRED", message: "Sign in" } }, { status: 401 });
  globalThis.fetch = async (input, init) => {
    const url = String(input);
    if ((init?.method ?? "GET") !== "GET") {
      writes.push(`${init.method} ${url}`);
      return Response.json({}, { status: 201 });
    }
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/manage")) {
      reads.manage++;
      return options.manage(reads.manage, unauthorized);
    }
    if (url.endsWith("/participations/me"))
      return options.participation(reads.manage, unauthorized);
    if (url.endsWith("/history") || url.endsWith("/origin"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith(`/${offer.id}`)) return Response.json(saved);
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  };
  const view = render(
    React.createElement(
      RoutedFrontendProvider,
      {
        transport: {
          baseUrl: "http://localhost",
          authenticationHref: (returnTo) => `/auth?returnTo=${encodeURIComponent(returnTo)}`,
        },
      },
      React.createElement(RideOfferDetailPage, { offerId: offer.id }),
    ),
  );
  return {
    view,
    offer,
    writes,
    done() {
      cleanup();
      globalThis.fetch = previousFetch;
    },
  };
}

const notOwner = () =>
  Response.json({ error: { code: "RIDE_OFFER_MANAGE_FORBIDDEN", message: "No" } }, { status: 403 });
const noParticipation = () =>
  Response.json(
    { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
    { status: 404 },
  );

test("a signed-out viewer of an open Offer with seats is offered Sign in that returns to the same Offer", async () => {
  const t = await renderSignedOutOffer({
    manage: (_n, unauthorized) => unauthorized(),
    participation: (_n, unauthorized) => unauthorized(),
  });
  try {
    await waitFor(() => assert.ok(t.view.getByText("Sign in to request a seat on this Ride.")));
    assert.equal(
      t.view.getByText("Sign in").getAttribute("href"),
      `/auth?returnTo=${encodeURIComponent(`/rides/offers/${t.offer.id}`)}`,
    );
    assert.equal(t.view.queryByText(/not accepting new participation/), null);
    assert.equal(t.view.queryByText("Seats requested"), null);
    assert.deepEqual(t.writes, []);
  } finally {
    t.done();
  }
});

test("a temporary protected-read failure on an open Offer is not shown as signed out or closed, and Retry recovers", async () => {
  const t = await renderSignedOutOffer({
    manage: (attempt) =>
      attempt === 1
        ? Response.json(
            { error: { code: "SERVICE_UNAVAILABLE", message: "Try later" } },
            { status: 503 },
          )
        : notOwner(),
    participation: () => noParticipation(),
  });
  try {
    await waitFor(() =>
      assert.ok(t.view.getByText(/seat request status could not be confirmed right now/)),
    );
    assert.equal(t.view.queryByText("Sign in"), null);
    assert.equal(t.view.queryByText(/not accepting new participation/), null);
    assert.equal(t.view.queryByText("Seats requested"), null);
    fireEvent.click(t.view.getByText("Retry"));
    await waitFor(() => assert.ok(t.view.getByText("Seats requested")));
    assert.deepEqual(t.writes, []);
  } finally {
    t.done();
  }
});

test("only a full Offer is called closed, and it never offers Sign in", async () => {
  const t = await renderSignedOutOffer({
    availableSeats: 0,
    manage: (_n, unauthorized) => unauthorized(),
    participation: (_n, unauthorized) => unauthorized(),
  });
  try {
    await waitFor(() => assert.ok(t.view.getByText(/not accepting new participation requests/)));
    assert.equal(t.view.queryByText("Sign in"), null);
  } finally {
    t.done();
  }
});

test("an accepted seat opens its own private Whistle card for the driver and the passenger, and a chat failure never reads as a failed acceptance", async () => {
  const previousFetch = globalThis.fetch;
  const { offer, participation } = offerFixture();
  const requested = { ...participation, id: "participation-still-requested", status: "REQUESTED" };
  const whistleReads = [];
  let whistleStatus = 200;
  let passenger = false;
  let sharedPoint = null;
  globalThis.fetch = async (input) => {
    const url = String(input);
    const board = url.match(/\/whistles\/contexts\/RIDE_PARTICIPATION\/([^/?]+)/);
    if (board) {
      whistleReads.push(decodeURIComponent(board[1]));
      return whistleStatus === 200
        ? Response.json({
            items: [],
            remainingToday: 11,
            resetsAt: new Date(Date.now() + 3_600_000).toISOString(),
            nextCursor: null,
          })
        : Response.json(
            { error: { code: "UNAVAILABLE", message: "Down" } },
            { status: whistleStatus },
          );
    }
    if (url.endsWith("/map-location")) return Response.json(null);
    if (url.endsWith("/history"))
      return Response.json(
        { error: { code: "RIDE_OFFER_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/participations/me") && passenger) return Response.json(participation);
    if (url.endsWith("/participations/me"))
      return Response.json(
        { error: { code: "RIDE_PARTICIPATION_NOT_FOUND", message: "Not found" } },
        { status: 404 },
      );
    if (url.endsWith("/manage") && passenger)
      return Response.json(
        { error: { code: "RIDE_OFFER_MANAGE_FORBIDDEN", message: "No" } },
        { status: 403 },
      );
    if (url.endsWith("/manage"))
      return Response.json({
        ...offer,
        driverUserId: "driver",
        participations: [participation, requested],
      });
    if (url.endsWith("/origin"))
      return Response.json({ label: "Origin", latitude: 36.7, longitude: 10.1 });
    if (url.includes("/meeting-point") && sharedPoint) return Response.json(sharedPoint);
    if (url.includes("/meeting-point"))
      return Response.json(
        { error: { code: "RIDE_MEETING_POINT_NOT_AVAILABLE", message: "None" } },
        { status: 409 },
      );
    if (url.endsWith(`/${offer.id}`)) return Response.json(offer);
    return Response.json({ error: { code: "NOT_FOUND", message: "Not found" } }, { status: 404 });
  };
  const previousVisibilityState = Object.getOwnPropertyDescriptor(document, "visibilityState");
  Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" });
  const mount = () =>
    render(
      React.createElement(
        RoutedFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(RideOfferDetailPage, { offerId: offer.id }),
      ),
    );
  try {
    // Driver: one card for the accepted passenger, none for the passenger still awaiting a decision.
    let view = mount();
    await waitFor(() => assert.ok(view.getByText("RIDE · PRIVATE")));
    assert.equal(view.getAllByText("RIDE · PRIVATE").length, 1);
    await waitFor(() => assert.deepEqual([...new Set(whistleReads)], [participation.id]));
    cleanup();

    // Passenger: only their own accepted participation opens a card.
    whistleReads.length = 0;
    passenger = true;
    view = mount();
    await waitFor(() => assert.ok(view.getByText("RIDE · PRIVATE")));
    await waitFor(() => assert.deepEqual([...new Set(whistleReads)], [participation.id]));
    // The shared card holds the Whistle and the meeting-point state: not shared yet, then authorized.
    const card = () => view.container.querySelector(".ride-coordination");
    assert.ok(card()?.textContent?.includes("Share a Seat · Passenger view"));
    assert.ok(card()?.textContent?.includes("RIDE · PRIVATE"));
    await waitFor(() =>
      assert.ok(
        card()?.textContent?.includes("The driver has not shared the exact meeting point yet."),
      ),
    );
    cleanup();
    sharedPoint = {
      id: "meeting-point-1",
      participationId: participation.id,
      label: "Gate 3",
      latitude: 36.8,
      longitude: 10.2,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    view = mount();
    await waitFor(() => assert.ok(card()?.textContent?.includes("Gate 3")));
    assert.ok(card()?.textContent?.includes("RIDE · PRIVATE"));
    assert.equal(
      card()?.textContent?.includes("The driver has not shared the exact meeting point yet."),
      false,
    );
    cleanup();
    sharedPoint = null;

    // The server refusing the room (not a party, or the ride is no longer live) shows no card.
    whistleStatus = 403;
    view = mount();
    await waitFor(() => assert.ok(view.getByText("Ride Coordination")));
    await waitFor(() =>
      assert.ok(!view.queryByText("RIDE · PRIVATE"), "The refused Whistle card should be removed"),
    );
    cleanup();

    // A chat outage keeps the saved acceptance visible and never says the acceptance failed.
    whistleStatus = 503;
    view = mount();
    await waitFor(() => assert.ok(view.getByText("Down")));
    assert.ok(view.getByText("Ride Coordination"));
    assert.equal(view.queryByText(/Unable to update participation/), null);
  } finally {
    cleanup();
    globalThis.fetch = previousFetch;
    if (previousVisibilityState)
      Object.defineProperty(document, "visibilityState", previousVisibilityState);
    else delete document.visibilityState;
  }
});
