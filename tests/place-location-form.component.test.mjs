import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";

registerHooks({
  resolve(specifier, context, next) {
    const source =
      specifier === "maplibre-gl"
        ? "export class Map { constructor(){ throw new Error('No WebGL'); } } export class Marker {} export class NavigationControl {} export function setWorkerUrl(){}"
        : specifier.includes("?worker&url")
          ? "export default '/worker.js'"
          : specifier.endsWith(".css")
            ? "export default {}"
            : null;
    return source
      ? { url: `data:text/javascript,${encodeURIComponent(source)}`, shortCircuit: true }
      : next(specifier, context);
  },
});

test("PlaceForm keeps the address and confirmed point together across search, GPS, cancel and edits", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  const old = new Map();
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Node",
    "Event",
    "FormData",
    "fetch",
    "React",
  ]) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    if (key in dom.window && key !== "fetch") {
      Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
    }
  }
  const queries = [];
  const lookups = [];
  let fail = false;
  let catalogReads = 0;
  const canonical = [
    {
      id: "canonical",
      name: "Registered venue",
      address: "Canonical address",
      latitude: 36.8,
      longitude: 10.17,
      images: [],
      imageUrl: null,
    },
  ];
  let matches = [{ label: "Confirmed venue", latitude: 36.8, longitude: 10.17 }];
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: async (url, init) => {
      if (String(url) === "http://localhost/api/v1/geolocation/reverse") {
        lookups.push(JSON.parse(init.body));
        return Response.json({ label: "Address from lookup", latitude: 1, longitude: 1 });
      }
      if (String(url) === "http://localhost/api/public/v1/places") {
        catalogReads++;
        return Response.json(canonical);
      }
      assert.equal(String(url), "http://localhost/api/v1/geolocation/search");
      queries.push(JSON.parse(init.body).query);
      return fail
        ? Response.json(
            {
              error: {
                code: "GEOLOCATION_UNAVAILABLE",
                message: "Location search is temporarily unavailable",
              },
            },
            { status: 503 },
          )
        : Response.json(matches);
    },
  });
  const gpsOptions = [];
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition(ok, _failure, options) {
        gpsOptions.push(options);
        ok({ coords: { latitude: 0, longitude: 0, accuracy: 12 }, timestamp: Date.now() });
      },
    },
  });
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", { value: React, configurable: true });
    const { render, fireEvent, cleanup, waitFor } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PlaceForm } = await import("../packages/frontend/src/places/PlaceForm.tsx");
    const submitted = [];
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        {
          transport: { baseUrl: "http://localhost" },
        },
        React.createElement(PlaceForm, {
          pending: false,
          submitLabel: "Save fixture",
          onSubmit: async (input) => submitted.push(input),
        }),
      ),
    );
    try {
      fireEvent.change(view.getByLabelText("Place name *"), { target: { value: "Fixture venue" } });
      const address = view.getByLabelText("Address *");
      fireEvent.change(address, { target: { value: "First address" } });
      assert.deepEqual(queries, []);
      const open = () =>
        fireEvent.click(view.getByRole("button", { name: "Choose on map or search" }));
      open();
      const search = await view.findByLabelText("Address or place");
      assert.equal(search.value, "First address");
      fireEvent.click(view.getByText("Search"));
      fireEvent.click(await view.findByRole("button", { name: "Confirmed venue" }));
      assert.equal(address.value, "First address");
      fireEvent.click(view.getByText("Confirm location"));
      assert.equal(address.value, "Confirmed venue");
      fireEvent.submit(view.container.querySelector("form"));
      assert.deepEqual(
        [submitted[0].address, submitted[0].latitude, submitted[0].longitude],
        ["Confirmed venue", 36.8, 10.17],
      );
      open();
      await view.findByLabelText("Address or place");
      matches = [];
      fireEvent.click(view.getByText("Search"));
      await view.findByText(/No locations found/);
      fail = true;
      fireEvent.click(view.getByText("Search"));
      await view.findByText("Location search is temporarily unavailable");
      fireEvent.change(view.getByLabelText("Address or place"), {
        target: { value: "Registered venue" },
      });
      fireEvent.click(view.getByText("Search"));
      fireEvent.click(
        await view.findByRole("button", { name: "Registered venue · Canonical address" }),
      );
      assert.equal(view.getByLabelText("Location description").value, "Canonical address");
      assert.equal(catalogReads, 2);
      fireEvent.click(view.getByText("Use current location"));
      fireEvent.click(view.getByText("Cancel"));
      assert.equal(address.value, "Confirmed venue");
      fireEvent.click(view.getByRole("button", { name: "Choose with GPS" }));
      await view.findByLabelText("Address or place");
      fireEvent.click(view.getByText("Use current location"));
      await waitFor(() => assert.equal(view.getByText("Confirm location").disabled, false));
      assert.equal(view.queryByRole("region", { name: "Choose location on map" }), null);
      fireEvent.click(view.getByText("Confirm location"));
      assert.equal(view.getByLabelText(/Latitude/).value, "0");
      assert.equal(gpsOptions.at(-1).maximumAge, 0);
      assert.deepEqual(lookups, []);
      open();
      await view.findByLabelText("Address or place");
      fireEvent.click(view.getByRole("button", { name: "Look up address for selected point" }));
      await waitFor(() =>
        assert.equal(view.getByLabelText("Location description").value, "Address from lookup"),
      );
      fireEvent.click(view.getByRole("button", { name: "Confirm location" }));
      assert.deepEqual(lookups, [{ latitude: 0, longitude: 0 }]);
      fireEvent.submit(view.container.querySelector("form"));
      assert.deepEqual(
        [submitted.at(-1).address, submitted.at(-1).latitude, submitted.at(-1).longitude],
        ["Address from lookup", 0, 0],
      );
      const previousSubmissions = submitted.length;
      fireEvent.change(view.getByLabelText(/Longitude/), { target: { value: "" } });
      fireEvent.submit(view.container.querySelector("form"));
      assert.equal(submitted.length, previousSubmissions);
      assert.match(view.getByRole("alert").textContent, /latitude and longitude together/);
      fireEvent.change(address, { target: { value: "A different street" } });
      fireEvent.submit(view.container.querySelector("form"));
      assert.deepEqual(
        [submitted.at(-1).address, submitted.at(-1).latitude, submitted.at(-1).longitude],
        ["A different street", null, null],
      );
    } finally {
      cleanup();
    }
  } finally {
    for (const [key, value] of old) {
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});

test("venue links prefer valid coordinates and fall back to canonical address on OpenStreetMap", async () => {
  const { openStreetMapHref } =
    await import("../packages/frontend/src/places/place-map-location.ts");
  const venue = { address: "Main & First", houma: "Centre", city: "Tunis" };
  const marker = new URL(openStreetMapHref({ ...venue, latitude: 0, longitude: 0 }));
  assert.equal(marker.origin, "https://www.openstreetmap.org");
  assert.equal(marker.searchParams.get("mlat"), "0");
  assert.equal(marker.searchParams.get("mlon"), "0");
  for (const latitude of [null, 91]) {
    const fallback = new URL(openStreetMapHref({ ...venue, latitude, longitude: 0 }));
    assert.equal(fallback.pathname, "/search");
    assert.equal(fallback.searchParams.get("query"), "Main & First, Centre, Tunis");
  }
});

test("Pitch location confirmation commits address and geography together; cancelling preserves the prior venue", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", { url: "http://localhost" });
  const old = new Map();
  for (const key of [
    "window",
    "document",
    "navigator",
    "HTMLElement",
    "Node",
    "Event",
    "FormData",
    "fetch",
    "React",
  ]) {
    old.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    if (key in dom.window && key !== "fetch") {
      Object.defineProperty(globalThis, key, { value: dom.window[key], configurable: true });
    }
  }
  Object.defineProperty(globalThis, "fetch", {
    configurable: true,
    value: async (url) => {
      if (String(url) === "http://localhost/api/public/v1/places") return Response.json([]);
      assert.equal(String(url), "http://localhost/api/v1/geolocation/search");
      return Response.json([
        {
          label: "Confirmed new pitch",
          latitude: 48.85,
          longitude: 2.35,
          external: {
            provider: "openstreetmap",
            names: {},
            address: { locality: "Paris", countryCode: "FR", neighborhood: "Centre" },
          },
        },
      ]);
    },
  });
  try {
    const React = await import("react");
    Object.defineProperty(globalThis, "React", { value: React, configurable: true });
    const { render, fireEvent, cleanup } = await import("@testing-library/react");
    const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
    const { PlaceLocationFields } =
      await import("../packages/frontend/src/places/PlaceLocationFields.tsx");
    function Venue() {
      const [location, setLocation] = React.useState({
        address: "Original venue",
        latitude: "36.8",
        longitude: "10.17",
      });
      const [geo, setGeo] = React.useState({
        city: "Tunis",
        countryCode: "TN",
        houma: "Original Hooma",
      });
      return React.createElement(PlaceLocationFields, {
        ...geo,
        value: location,
        onChange: setLocation,
        onGeographyChange: setGeo,
        showCountry: true,
        showCoordinates: false,
        autoFillGeography: true,
        preserveLabelOnMove: false,
      });
    }
    const view = render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        React.createElement(Venue),
      ),
    );
    try {
      const values = () => [
        view.getByLabelText("Address *").value,
        view.getByLabelText("City").value,
        view.getByRole("combobox", { name: "Country" }).value,
        view.getByLabelText("Houma").value,
      ];
      const choose = async () => {
        fireEvent.click(view.getByRole("button", { name: "Choose on map or search" }));
        const search = await view.findByLabelText("Address or place");
        fireEvent.change(search, { target: { value: "new pitch" } });
        fireEvent.click(view.getByText("Search"));
        fireEvent.click(await view.findByRole("button", { name: "Confirmed new pitch" }));
      };
      const original = ["Original venue", "Tunis", "TN", "Original Hooma"];
      await choose();
      assert.deepEqual(values(), original);
      fireEvent.click(view.getByText("Cancel"));
      assert.deepEqual(values(), original);
      await choose();
      fireEvent.click(view.getByText("Confirm location"));
      assert.deepEqual(values(), ["Confirmed new pitch", "Paris", "FR", "Centre"]);
    } finally {
      cleanup();
    }
  } finally {
    for (const [key, value] of old) {
      if (value) Object.defineProperty(globalThis, key, value);
      else Reflect.deleteProperty(globalThis, key);
    }
    dom.window.close();
  }
});
