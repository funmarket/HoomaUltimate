import { openFlowDom } from "./helpers/flow-dom.js";
import assert from "node:assert/strict";
import test, { afterEach } from "node:test";

/**
 * Drive opens its own pages inside the running app. A plain anchor would load the whole document
 * again, so an unmodified click has to be taken over and answered with an in-app route change.
 */
const future = "2030-06-13T12:00:00.000Z";
const offer = {
  id: "offer-1",
  context: "GENERAL",
  status: "OPEN",
  destination: { type: "CUSTOM", label: "Stade Olympique" },
  customDestinationLocation: null,
  originAreaLabel: "Lac 2",
  originLocation: null,
  departureAt: future,
  totalSeats: 2,
  availableSeats: 2,
  compensationTerms: { type: "FREE" },
  vehicleMake: null,
  vehicleModel: null,
  vehicleColor: null,
  note: null,
  waypoints: [],
  hasVehiclePhoto: false,
  createdAt: future,
  updatedAt: future,
};

function respond(url: string, init?: RequestInit): unknown {
  if (url.includes("/auth/session")) return null;
  if (init?.method === "POST" && url.endsWith("/api/v1/rides/offers")) return offer;
  return { items: [], nextCursor: null };
}

async function openDrive(path: string) {
  const { React, rtl } = await openFlowDom(respond);
  window.history.replaceState({ idx: 0 }, "", path);
  const { BrowserRouter, Route, Routes, useLocation } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context.tsx");
  const { RideFeatureGrid } = await import("../packages/frontend/src/rides/RideFeatureGrid.tsx");
  const { RideOfferCard } = await import("../packages/frontend/src/rides/RideOfferCard.tsx");
  const { RideOfferCreatePage } =
    await import("../packages/frontend/src/rides/RideOfferCreatePage.tsx");
  const h = React.createElement;
  const Address = () => {
    const { pathname, search } = useLocation();
    return h("output", null, pathname + search);
  };
  const home = h(
    React.Fragment,
    null,
    h(RideFeatureGrid),
    h(RideOfferCard, { offer: offer as never, photoUrl: "" }),
  );
  const view = rtl.render(
    h(
      BrowserRouter,
      null,
      h(Address),
      h(
        HoomaFrontendProvider,
        { transport: { baseUrl: "http://localhost" } },
        h(
          Routes,
          null,
          h(Route, { path: "/rides", element: home }),
          h(Route, { path: "/rides/offers/new", element: h(RideOfferCreatePage) }),
          h(Route, { path: "*", element: null }),
        ),
      ),
    ),
  );
  return { rtl, view, address: () => view.container.querySelector("output")?.textContent };
}

afterEach(async () => (await import("@testing-library/react")).cleanup());

test("every Drive shortcut and ride card opens inside the app, without loading the document again", async () => {
  for (const [name, target] of [
    [/Match Day Ride/, "/rides/request?context=MATCHDAY&shortcut=match-day"],
    [/HOOMA Places/, "/rides/request?context=GENERAL&shortcut=hooma-places"],
    [/Pick Me Up/, "/rides/request?context=GENERAL&shortcut=pick-me-up"],
    [/Request a Ride/, "/rides/request"],
    [/Stade Olympique/, "/rides/offers/offer-1"],
  ] as const) {
    const { rtl, view, address } = await openDrive("/rides");
    const link = view.getByRole("link", { name });
    // fireEvent returns false when the app took the click over from the browser.
    assert.equal(rtl.fireEvent.click(link), false, `${name} loaded the document`);
    await rtl.waitFor(() => assert.equal(address(), target));
    rtl.cleanup();
  }
});

test("a click meant for a new tab stays with the browser", async () => {
  const { rtl, view, address } = await openDrive("/rides");
  const link = view.getByRole("link", { name: /Match Day Ride/ });
  // Stops JSDOM from attempting the navigation after the app has had its chance to take it.
  let takenByApp = false;
  document.addEventListener("click", (event) => {
    takenByApp = event.defaultPrevented;
    event.preventDefault();
  });
  rtl.fireEvent.click(link, { ctrlKey: true });
  assert.equal(takenByApp, false);
  assert.equal(address(), "/rides");
});

test("Create another opens an empty form, not the ride just saved", async () => {
  const { rtl, view } = await openDrive("/rides/offers/new?context=GENERAL");
  const from = await view.findByLabelText("Where are you leaving from?");
  rtl.fireEvent.change(from, { target: { value: "Lac 2" } });
  rtl.fireEvent.change(view.getByLabelText(/Address or approved place/), {
    target: { value: "Stade Olympique" },
  });
  rtl.fireEvent.submit(view.container.querySelector("form") as HTMLFormElement);
  rtl.fireEvent.click(await view.findByRole("link", { name: "Create another" }));
  const fresh = (await view.findByLabelText("Where are you leaving from?")) as HTMLInputElement;
  assert.equal(fresh.value, "");
  assert.equal(view.queryByText("RIDE OFFER CREATED"), null);
});
