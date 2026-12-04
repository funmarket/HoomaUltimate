import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type { RideProductId } from "@hooma/contracts/ride-products";
import type { RideProductDestinationValue } from "../packages/frontend/src/rides/RideProductDestination";

const noDestination: RideProductDestinationValue = {
  type: "PLACE",
  placeId: "",
  eventId: "",
  customDestinationLabel: "",
  matchEventId: null,
};
const place = (placeId: string, name: string) => ({
  placeId,
  name,
  city: "Tunis",
  latitude: 36.8,
  longitude: 10.1,
});
const catalogue = (items: ReturnType<typeof place>[], nextCursor: string | null = null) =>
  Response.json({ items, nextCursor });

test("Ride V2 destination chooses authorized places, discards stale searches, and keeps matches supplementary", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides/product/MATCHDAY_RIDE?actor=OFFER",
  });
  const React = await import("react");
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
    React,
  })) {
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
  const { act, cleanup, fireEvent, render, waitFor, within } =
    await import("@testing-library/react");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideProductDestination } =
    await import("../packages/frontend/src/rides/RideProductDestination");
  const originalFetch = globalThis.fetch;
  let activeFetch: (url: URL) => Response | Promise<Response> = () => catalogue([]);
  let selected: RideProductDestinationValue | undefined;
  const requests: URL[] = [];
  let submitCount = 0;

  function Fixture({
    product,
    initial,
  }: {
    product: RideProductId;
    initial: RideProductDestinationValue;
  }) {
    const [value, setValue] = React.useState(initial);
    return React.createElement(
      "form",
      {
        onSubmit: (event) => {
          event.preventDefault();
          submitCount++;
        },
      },
      React.createElement(RideProductDestination, {
        product,
        value,
        onChange: (next) => {
          selected = next;
          setValue(next);
        },
      }),
    );
  }

  const mount = (product: RideProductId, initial = noDestination) =>
    render(
      React.createElement(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://api.test" } },
        React.createElement(Fixture, { product, initial }),
      ),
    );
  globalThis.fetch = async (input) => {
    const url = new URL(String(input));
    if (
      url.pathname === "/api/v1/rides/destinations" ||
      url.pathname === "/api/v1/play/open-matches" ||
      url.pathname === "/api/public/v1/events"
    ) {
      requests.push(url);
      return activeFetch(url);
    }
    return Response.json({ items: [], nextCursor: null });
  };
  try {
    let resolveStale!: (response: Response) => void;
    const stale = new Promise<Response>((resolve) => {
      resolveStale = resolve;
    });
    let secondPageAttempts = 0;
    const event = (
      id: string,
      title: string,
      placeId: string,
      type: "PLAY" | "WATCH" = "PLAY",
      status = "PUBLISHED",
      kind = "MATCH",
    ) => ({
      id,
      title,
      placeId,
      type,
      status,
      startsAt: "2027-01-12T17:00:00.000Z",
      ...(type === "WATCH" ? { watchDetails: { kind } } : {}),
    });
    activeFetch = (url) => {
      if (url.pathname.endsWith("/open-matches")) {
        return Response.json({
          items: [
            event("play", "Local published match", "place-2"),
            event("foreign", "Foreign match", "place-99"),
            event("cancelled", "Cancelled match", "place-2", "PLAY", "CANCELLED"),
          ],
          nextCursor: null,
        });
      }
      if (url.pathname.endsWith("/events")) {
        assert.equal(url.searchParams.get("placeId"), "place-2");
        return Response.json({
          items: [
            event("watch", "Local published watch", "place-2", "WATCH"),
            event("cultural", "Local music night", "place-2", "WATCH", "PUBLISHED", "CULTURAL"),
          ],
          nextCursor: null,
        });
      }
      assert.equal(url.searchParams.get("product"), "MATCHDAY_RIDE");
      assert.equal(url.searchParams.get("limit"), "20");
      if (url.searchParams.get("q") === "old") return stale;
      if (url.searchParams.get("cursor") === "cursor-2") {
        secondPageAttempts++;
        if (secondPageAttempts === 1) {
          return Response.json(
            { error: { message: "Catalogue temporarily unavailable" } },
            { status: 503 },
          );
        }
        return catalogue([place("place-3", "Second venue")]);
      }
      if (url.searchParams.get("q") === "new")
        return catalogue([place("place-2", "New football venue")], "cursor-2");
      return catalogue([place("place-1", "Initial football venue")]);
    };
    const matchday = mount("MATCHDAY_RIDE");
    await matchday.findByRole("button", { name: "Choose Initial football venue, Tunis" });
    assert.equal(matchday.queryByLabelText("Destination type"), null);
    assert.equal(matchday.queryByLabelText("Destination address or place"), null);
    const query = matchday.getByRole("searchbox", { name: "Search destinations" });
    fireEvent.change(query, { target: { value: "old" } });
    fireEvent.keyDown(query, { key: "Enter" });
    await waitFor(() => assert(requests.some((url) => url.searchParams.get("q") === "old")));
    fireEvent.change(query, { target: { value: "new" } });
    fireEvent.click(matchday.getByRole("button", { name: "Search destinations" }));
    const venue = await matchday.findByRole("button", { name: "Choose New football venue, Tunis" });
    await act(() => resolveStale(catalogue([place("stale", "Stale venue")])));
    assert.equal(matchday.queryByRole("button", { name: /Stale venue/ }), null);
    assert.equal(submitCount, 0);

    fireEvent.click(matchday.getByRole("button", { name: "Load more destinations" }));
    await matchday.findByText("Catalogue temporarily unavailable");
    assert(matchday.getByRole("button", { name: "Choose New football venue, Tunis" }));
    fireEvent.click(matchday.getByRole("button", { name: "Retry destinations" }));
    await matchday.findByRole("button", { name: "Choose Second venue, Tunis" });
    assert.equal(secondPageAttempts, 2);
    fireEvent.click(venue);
    assert.equal(selected?.type, "PLACE");
    assert.equal(selected?.placeId, "place-2");
    assert.equal(selected?.selectionLabel, "New football venue, Tunis");
    const match = await matchday.findByLabelText("Published match (optional)");
    await within(match).findByRole("option", { name: /Local published match/ });
    assert(within(match).getByRole("option", { name: /Local published watch/ }));
    assert.equal(
      within(match).queryByRole("option", { name: /Foreign match|Cancelled match|music night/ }),
      null,
    );
    fireEvent.change(match, { target: { value: "play" } });
    assert.equal(selected?.matchEventId, "play");
    assert.equal(selected?.placeId, "place-2");
    fireEvent.click(matchday.getByRole("button", { name: "Clear destination" }));
    assert.equal(selected?.placeId, "");
    assert.equal(selected?.matchEventId, null);
    matchday.unmount();

    requests.length = 0;
    activeFetch = (url) => {
      assert.equal(url.pathname, "/api/v1/rides/destinations");
      assert.equal(url.searchParams.get("product"), "HOOMA_RIDE");
      return catalogue([place("restaurant", "Approved non-football place")]);
    };
    const hooma = mount("HOOMA_RIDE");
    fireEvent.click(
      await hooma.findByRole("button", { name: "Choose Approved non-football place, Tunis" }),
    );
    assert.equal(selected?.placeId, "restaurant");
    assert.equal(hooma.queryByLabelText("Published match (optional)"), null);
    assert.equal(hooma.queryByLabelText("Destination type"), null);
    hooma.unmount();

    requests.length = 0;
    const arbitrary = mount("ON_MY_WAY", { ...noDestination, type: "CUSTOM" });
    const custom = arbitrary.getByLabelText("Destination address or place");
    fireEvent.change(custom, { target: { value: "Local landmark" } });
    assert.equal(selected?.type, "CUSTOM");
    assert.equal(selected?.customDestinationLabel, "Local landmark");
    assert.equal(selected?.customDestinationLocation, null);
    assert(arbitrary.getByRole("button", { name: "Choose on map" }));
    assert.equal(requests.length, 0);
    arbitrary.unmount();
  } finally {
    cleanup();
    globalThis.fetch = originalFetch;
    dom.window.close();
  }
});
