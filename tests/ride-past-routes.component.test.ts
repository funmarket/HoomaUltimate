import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import test from "node:test";
import { JSDOM } from "jsdom";
import { pastRides } from "../packages/frontend/src/rides/home/past-rides.ts";
import { rideCalendarEntry } from "../packages/frontend/src/rides/mine/ride-calendar.ts";

// The form draws a map; this test needs neither the map nor its styles.
registerHooks({
  resolve(specifier, context, next) {
    const stub = (source: string) => ({
      url: `data:text/javascript,${encodeURIComponent(source)}`,
      shortCircuit: true,
    });
    if (specifier === "maplibre-gl")
      return stub(
        "class Stub{addControl(){}on(){}once(){}remove(){}resize(){}getCanvas(){return {}}setLngLat(){return this}addTo(){return this}flyTo(){}getCenter(){return {lat:0,lng:0}}} export {Stub as Map, Stub as Marker, Stub as NavigationControl}; export function setWorkerUrl(){}",
      );
    if (specifier.includes("?worker&url") || specifier.endsWith(".css"))
      return stub("export default ''");
    return next(specifier, context);
  },
});

const now = Date.parse("2026-12-25T12:00:00.000Z");
const day = (offset: number) => new Date(now + offset * 86_400_000).toISOString();
const page = (items: unknown[]) => ({ items, nextCursor: null });
const custom = (label: string) => ({ type: "CUSTOM", label });

const request = (id: string, label: string, offset: number, more: object = {}) => ({
  id,
  context: "GENERAL",
  status: "COMPLETED",
  destination: custom(label),
  pickupAreaLabel: "Lac 2",
  pickupLocation: { label: "Rue 1", latitude: 36.8, longitude: 10.2 },
  customDestinationLocation: { latitude: 36.7, longitude: 10.1 },
  desiredDepartureAt: day(offset),
  expiresAt: day(offset),
  passengerCount: 3,
  compensationTerms: { type: "FREE" },
  note: "old note",
  audience: { scope: "GLOBAL", communities: [] },
  matchDayLeg: null,
  endpointPolicy: null,
  ...more,
});
const offer = (id: string, label: string, offset: number, more: object = {}) => ({
  id,
  context: "GENERAL",
  status: "COMPLETED",
  destination: custom(label),
  originAreaLabel: "Ariana",
  departureAt: day(offset),
  ...more,
});

test("past routes are the member's own, most recent first, each once, and never upcoming ones", () => {
  const rides = pastRides(
    {
      requests: page([
        request("r-next", "Upcoming", 1),
        request("r-new", "Airport", -1),
        request("r-old", "Airport", -9),
        request("r-cancelled", "Cancelled", -2, { status: "CANCELLED" }),
        request("r-event", "", -2, { destination: { type: "EVENT", title: "Derby" } }),
        request("r-pick", "Home", -4, { endpointPolicy: "CURRENT_LOCATION_PICKUP" }),
      ]),
      participations: page([
        { id: "p-1", status: "COMPLETED", offer: offer("o-joined", "Sousse", -2) },
        { id: "p-2", status: "REJECTED", offer: offer("o-refused", "Refused", -2) },
      ]),
      offers: page([offer("o-mine", "La Marsa", -3)]),
    } as never,
    now,
  );
  assert.deepEqual(
    rides.map((ride) => [ride.role, ride.destination, ride.href]),
    [
      ["PASSENGER", "Airport", "/rides/request?context=GENERAL&again=r-new"],
      ["PASSENGER", "Sousse", "/rides/request?context=GENERAL&trip=o-joined"],
      ["DRIVER", "La Marsa", "/rides/offers/new?context=GENERAL&again=o-mine"],
      ["PASSENGER", "Home", "/rides/request?context=GENERAL&shortcut=pick-me-up&again=r-pick"],
    ],
  );
});

test("a calendar entry carries the real Ride with escaped text and the public area only", () => {
  const entry = rideCalendarEntry(
    {
      requestId: "r-1",
      role: "PASSENGER",
      origin: "Lac 2, north",
      destination: "Stade; Rades",
      departureAt: "2026-12-26T19:30:00.000Z",
      passengerCount: 1,
      href: "/rides/requests/r-1",
    },
    now,
  );
  assert.match(entry, /DTSTART:20261226T193000Z\r\n/);
  assert.match(entry, /SUMMARY:Ride to Stade\\; Rades\r\n/);
  assert.match(entry, /LOCATION:Lac 2\\, north\r\n/);
});

test("starting a past Ride again fills in the route only and creates nothing by itself", async () => {
  const past = request("r-new", "Airport", -1);
  for (const [query, reads, pickup] of [
    ["again=r-new", "/rides/requests/r-new/manage", "Rue 1"],
    ["trip=o-joined", "/rides/offers/o-joined/history", "Ariana"],
    ["again=broken", "/rides/requests/broken/manage", null],
  ] as const) {
    const dom = new JSDOM("<!doctype html><body></body>", {
      url: `http://localhost/rides/request?context=GENERAL&${query}`,
    });
    for (const [key, value] of Object.entries({
      window: dom.window,
      document: dom.window.document,
      navigator: dom.window.navigator,
      HTMLElement: dom.window.HTMLElement,
      Element: dom.window.Element,
      Node: dom.window.Node,
      Event: dom.window.Event,
    }))
      Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
    const React = await import("react");
    Object.defineProperty(globalThis, "React", { value: React, configurable: true });
    const { cleanup, render, waitFor } = await import("@testing-library/react");
    const { RoutedFrontendProvider } = await import("./helpers/routed-frontend.ts");
    const { RideRequestCreatePage } =
      await import("../packages/frontend/src/rides/RideRequestCreatePage");
    const original = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = async (input, init) => {
      const url = String(input);
      calls.push(`${init?.method ?? "GET"} ${new URL(url).pathname}`);
      const json = (value: unknown, status = 200) => Response.json(value, { status });
      if (url.includes("broken")) return json({ error: { message: "gone" } }, 404);
      if (url.includes("/rides/requests/r-new")) return json(past);
      if (url.includes("/rides/offers/o-joined")) return json(offer("o-joined", "Airport", -2));
      return json(page([]));
    };
    try {
      const view = render(
        React.createElement(
          RoutedFrontendProvider,
          { transport: { baseUrl: "http://api.test" } },
          React.createElement(RideRequestCreatePage),
        ),
      );
      if (pickup === null) {
        await waitFor(() => assert.ok(view.getByText(/past route could not be filled in/)));
      } else {
        await waitFor(() => assert.ok(view.getAllByDisplayValue("Airport").length));
        assert.ok(view.getAllByDisplayValue(pickup).length);
        assert.equal(view.queryByDisplayValue("old note"), null);
      }
      assert.ok(
        calls.some((call) => call.endsWith(reads.replace("/manage", "")) || call.endsWith(reads)),
        calls.join("\n"),
      );
      assert.deepEqual(
        calls.filter((call) => !call.startsWith("GET")),
        [],
      );
    } finally {
      cleanup();
      globalThis.fetch = original;
    }
  }
});
