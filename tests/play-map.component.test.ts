import assert from "node:assert/strict";
import test from "node:test";
import { openFlowDom } from "./helpers/flow-dom.js";

const match = (id: string, title: string, mapLocation?: object) => ({
  id,
  title,
  description: null,
  startsAt: new Date(Date.now() + 86_400_000).toISOString(),
  venueName: "Court",
  address: null,
  place: null,
  capacity: 10,
  community: null,
  playDetails: { format: "FIVE_V_FIVE" },
  _count: { rsvps: 3, checkIns: 0 },
  ...(mapLocation ? { mapLocation } : {}),
});
const spot = { latitude: 36.86, longitude: 10.19, approximate: false };

test("games at one spot share a pin; a different spot or an area point gets its own", async () => {
  const { groupMatchPins } = await import("../packages/frontend/src/events/play-map-pins.js");
  const pins = groupMatchPins([
    match("a", "A", spot),
    match("b", "B", spot),
    match("c", "C", { ...spot, approximate: true }),
    match("d", "D"),
  ] as never);
  assert.deepEqual(
    pins.map((pin) => [pin.matches.map((game) => game.id), pin.approximate]),
    [
      [["a", "b"], false],
      [["c"], true],
    ],
  );
});

test("Show map swaps the list for the map, and keeps the games if the map cannot load", async () => {
  const asked: URL[] = [];
  const { React, rtl } = await openFlowDom((input) => {
    const url = new URL(input);
    if (url.pathname.endsWith("/open-matches/calendar")) return { truncated: false, items: [] };
    if (url.pathname.endsWith("/open-matches")) {
      asked.push(url);
      return {
        items: [match("a", "Friday seven", spot), match("b", "No point")],
        nextCursor: null,
      };
    }
    if (url.pathname.endsWith("/auth/session")) return Response.json(null);
    return { items: [], nextCursor: null };
  });
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.js");
  const { PlayPage } = await import("../packages/frontend/src/events/PlayPage.js");
  const openPlay = () =>
    rtl.render(
      React.createElement(
        MemoryRouter,
        null,
        React.createElement(
          HoomaFrontendProvider,
          { transport: { baseUrl: "http://api.test" } },
          React.createElement(PlayPage, {}),
        ),
      ),
    );
  let view = openPlay();
  try {
    await view.findByText("No point");
    assert.equal(asked[0]!.searchParams.get("location"), "1");
    const mapToggle = view.getByRole("button", { name: "Show map" });
    assert.equal(mapToggle.textContent, "Map");
    assert.ok(mapToggle.querySelector("svg"));
    rtl.fireEvent.click(mapToggle);
    await view.findByText("The map could not load.", {}, { timeout: 5000 });
    assert.ok(view.getByText("Friday seven"), "games stay reachable without a map");
    const listToggle = view.getByRole("button", { name: "Show list" });
    assert.equal(listToggle.textContent, "List");
    assert.ok(listToggle.querySelector("svg"));
    rtl.fireEvent.click(listToggle);
    assert.ok(view.getByText("No point"));

    // The last choice is how Play opens next time, both ways.
    view.unmount();
    view = openPlay();
    await view.findByText("No point");
    rtl.fireEvent.click(view.getByRole("button", { name: "Show map" }));
    view.unmount();
    view = openPlay();
    assert.ok(await view.findByRole("button", { name: "Show list" }));
  } finally {
    rtl.cleanup();
  }
});
