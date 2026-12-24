import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

const maps = [],
  markers = [];
class MapFake {
  handlers = {};
  sources = new Map();
  layers = new Set();
  fits = [];
  centers = [];
  keyboard = { disableRotation() {} };
  touchZoomRotate = { disableRotation() {} };
  constructor(options) {
    this.options = options;
    maps.push(this);
  }
  // As in MapLibre: false again whenever tiles are still loading.
  loadingTiles = false;
  isStyleLoaded() {
    return !this.loadingTiles;
  }
  getSource(id) {
    return this.sources.get(id);
  }
  addSource(id, { data }) {
    const source = { data, setData: (next) => (source.data = next) };
    this.sources.set(id, source);
  }
  getLayer(id) {
    return this.layers.has(id) || undefined;
  }
  addLayer({ id }) {
    this.layers.add(id);
  }
  getContainer() {
    return this.options.container;
  }
  fitBounds(bounds) {
    this.fits.push(bounds);
  }
  jumpTo({ center }) {
    this.centers.push(center);
  }
  on(event, callback) {
    this.handlers[event] = callback;
    if (event === "load") queueMicrotask(callback);
  }
  once() {}
  off() {}
  remove() {
    this.removed = true;
  }
}
class MarkerFake {
  constructor({ element }) {
    this.element = element;
    markers.push(this);
  }
  getElement() {
    return this.element;
  }
  setLngLat(value) {
    this.position = value;
    return this;
  }
  addTo() {
    return this;
  }
  remove() {
    this.removed = true;
  }
}
globalThis.__liveTrack = { Map: MapFake, Marker: MarkerFake };
registerHooks({
  resolve(specifier, context, next) {
    let source;
    if (specifier === "maplibre-gl")
      source =
        "export const Map=globalThis.__liveTrack.Map, Marker=globalThis.__liveTrack.Marker; export function setWorkerUrl(){}";
    else if (specifier.includes("?worker&url")) source = "export default '/worker.js'";
    else if (specifier.endsWith(".css")) source = "export default {}";
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
});

const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost/" });
for (const name of ["window", "document", "navigator", "HTMLElement", "Node", "getComputedStyle"])
  Object.defineProperty(globalThis, name, {
    value: name === "window" ? dom.window : dom.window[name],
    configurable: true,
  });
const React = await import("react");
globalThis.React = React;
const { render, cleanup, waitFor, act } = await import("@testing-library/react");
const { LiveTrackMap } = await import("../packages/frontend/src/maps/LiveTrackMap.tsx");
const { TrackDrawing } = await import("../packages/frontend/src/maps/TrackDrawing.tsx");

const at = (latitude, longitude = 10) => ({ latitude, longitude });
const fix = (latitude) => ({ coordinates: at(latitude), accuracyMeters: 8 });
const props = (extra) => ({ label: "Live run", segments: [], follow: true, ...extra });
const element = (extra) => React.createElement(LiveTrackMap, props(extra));
const line = (map) => map.sources.get("hooma-live-track").data.geometry.coordinates;

test("without any position no map is created, so no world view is shown", async () => {
  maps.length = 0;
  const view = render(element({ waiting: "Waiting for GPS" }));
  try {
    assert.ok(view.getByText("Waiting for GPS"));
    assert.equal(maps.length, 0);
  } finally {
    cleanup();
  }
});

test("a live run extends one line, follows the runner and never refits", async () => {
  maps.length = 0;
  markers.length = 0;
  const changes = [];
  const onFollowChange = (next) => changes.push(next);
  const view = render(element({ current: fix(36), segments: [[at(36)]], onFollowChange }));
  try {
    await waitFor(() => assert.equal(maps.length, 1));
    const [map] = maps;
    assert.deepEqual(map.options.center, [10, 36]);
    const credit = view.getByRole("link", { name: "OpenStreetMap contributors" });
    assert.equal(view.container.querySelector(".osm-map-canvas").contains(credit), false);
    view.rerender(
      element({
        current: fix(36.2),
        segments: [[at(36), at(36.1)], [at(36.15)], [at(36.17), at(36.2)]],
        onFollowChange,
      }),
    );
    assert.deepEqual(line(map), [
      [
        [10, 36],
        [10, 36.1],
      ],
      [
        [10, 36.17],
        [10, 36.2],
      ],
    ]);
    assert.deepEqual(map.centers.at(-1), [10, 36.2]);
    assert.equal(maps.length, 1);
    assert.equal(map.fits.length, 0);
    map.handlers.dragstart();
    assert.deepEqual(changes, [false]);
    assert.ok(map.sources.has("hooma-live-accuracy"));
  } finally {
    cleanup();
  }
  assert.equal(maps[0].removed, true);
});

test("a position that arrives while tiles are loading is still drawn", async () => {
  maps.length = 0;
  const view = render(element({ current: fix(36), segments: [[at(36)]] }));
  try {
    await waitFor(() => assert.ok(maps[0]?.sources.has("hooma-live-track")));
    maps[0].loadingTiles = true;
    view.rerender(element({ current: fix(36.1), segments: [[at(36), at(36.1)]] }));
    assert.deepEqual(line(maps[0]), [
      [
        [10, 36],
        [10, 36.1],
      ],
    ]);
  } finally {
    cleanup();
  }
});

test("each whole kilometre is marked, never counting the jump across a gap", async () => {
  maps.length = 0;
  markers.length = 0;
  // 0.001 degrees of latitude is about 111 m.
  const part = (from, count) => Array.from({ length: count }, (_, i) => at(from + i * 0.001));
  const segments = [part(36, 6), part(36.5, 10)];
  const view = render(element({ current: fix(36.509), segments }));
  try {
    await waitFor(() => assert.equal(maps.length, 1));
    await waitFor(() => assert.ok(markers.length > 0));
    const kilometres = markers.filter((marker) => marker.element.className.includes("--km"));
    assert.deepEqual(
      kilometres.map((marker) => [marker.element.textContent, marker.position]),
      [["1", [10, part(36.5, 10)[4].latitude]]],
    );
    assert.ok(maps[0].layers.has("hooma-live-track-casing"));
  } finally {
    cleanup();
  }
});

test("the position marker points the way the runner is heading", async () => {
  maps.length = 0;
  markers.length = 0;
  const view = render(element({ current: fix(36), segments: [[at(36)]] }));
  const here = () => markers.find((marker) => marker.element.className.includes("--here"));
  try {
    await waitFor(() => assert.ok(here()));
    assert.equal(here().element.dataset.heading, undefined);
    view.rerender(element({ current: fix(36), segments: [[at(36), at(36, 10.001)]] }));
    assert.equal(here().element.dataset.heading, "90");
  } finally {
    cleanup();
  }
});

test("a finished run is fitted once and shows start and finish", async () => {
  maps.length = 0;
  markers.length = 0;
  const segments = [[at(36), at(36.1, 10.2)]];
  const done = { segments, follow: false, finished: true };
  const view = render(element(done));
  try {
    await waitFor(() => assert.equal(maps.length, 1));
    view.rerender(element({ ...done, segments: [[...segments[0]]] }));
    assert.deepEqual(maps[0].fits, [
      [
        [10, 36],
        [10.2, 36.1],
      ],
    ]);
    assert.deepEqual(
      markers
        .filter((marker) => !marker.element.className.includes("--km"))
        .map((marker) => [marker.element.className, marker.position]),
      [
        ["osm-track-mark osm-track-mark--start", [10, 36]],
        ["osm-track-mark osm-track-mark--finish", [10.2, 36.1]],
      ],
    );
  } finally {
    cleanup();
  }
});

const connection = (online) => {
  Object.defineProperty(dom.window.navigator, "onLine", { value: online, configurable: true });
  act(() => void dom.window.dispatchEvent(new dom.window.Event(online ? "online" : "offline")));
};

test("one finger moves the map while running; a finished map leaves the page scrollable", async () => {
  maps.length = 0;
  const running = { current: fix(36), segments: [[at(36)]] };
  try {
    render(element(running));
    await waitFor(() => assert.equal(maps.length, 1));
    assert.equal(maps[0].options.cooperativeGestures, false);
    cleanup();
    render(element({ segments: [[at(36), at(36.1)]], follow: false, finished: true }));
    await waitFor(() => assert.equal(maps.length, 2));
    assert.equal(maps[1].options.cooperativeGestures, true);
  } finally {
    cleanup();
  }
});

test("with no connection the fallback shows at once, and the map returns with the signal", async () => {
  maps.length = 0;
  connection(false);
  const view = render(
    element({ current: fix(36), segments: [[at(36)]], failureFallback: "Drawing instead" }),
  );
  try {
    assert.ok(view.getByText("Drawing instead"));
    assert.equal(maps.length, 0);
    connection(true);
    await waitFor(() => assert.equal(maps.length, 1));
    // Tiles that failed are tried again when the connection returns.
    act(() => maps[0].handlers.error({}));
    assert.ok(view.getByText("Drawing instead"));
    connection(true);
    await waitFor(() => assert.equal(maps.length, 2));
  } finally {
    connection(true);
    cleanup();
  }
});

test("the drawing tells finish from start by shape and marks whole kilometres", () => {
  const view = render(
    React.createElement(TrackDrawing, {
      label: "Your route",
      segments: [Array.from({ length: 11 }, (_, i) => at(36 + i * 0.001))],
    }),
  );
  try {
    const drawing = view.getByRole("img", { name: "Your route" });
    assert.ok(drawing.querySelector("circle.osm-track-drawing__start"));
    assert.ok(drawing.querySelector("rect.osm-track-drawing__finish"));
    assert.deepEqual(
      [...drawing.querySelectorAll("text")].map((text) => text.textContent),
      ["1"],
    );
  } finally {
    cleanup();
  }
});

test("the offline drawing draws each part of the route with no map library", () => {
  maps.length = 0;
  const view = render(
    React.createElement(TrackDrawing, {
      label: "Your route",
      segments: [
        [at(36), at(36.001)],
        [at(36.002), at(36.003, 10.001)],
      ],
    }),
  );
  try {
    const drawing = view.getByRole("img", { name: "Your route" });
    const lines = [...drawing.querySelectorAll("polyline")];
    assert.equal(lines.length, 2);
    assert.equal(drawing.querySelectorAll(".osm-track-drawing__start").length, 1);
    const [, firstY] = lines[0].getAttribute("points").split(" ")[0].split(",").map(Number);
    const [, lastY] = lines[1].getAttribute("points").split(" ")[1].split(",").map(Number);
    assert.ok(lastY < firstY, "north is up");
    assert.equal(maps.length, 0);
  } finally {
    cleanup();
  }
});
