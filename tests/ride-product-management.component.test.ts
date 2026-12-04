import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import type {
  OwnerRideV2Offer,
  OwnerRideV2Request,
  PublicRideV2Offer,
  PublicRideV2Request,
} from "@hooma/contracts/ride-products";
import type { RideParticipation } from "@hooma/contracts/rides";

const departure = new Date(Date.now() + 24 * 60 * 60_000).toISOString();
const recorded = new Date().toISOString();
const offer = {
  id: "v2-offer",
  kind: "V2",
  productId: "ON_MY_WAY",
  status: "OPEN",
  destination: { type: "CUSTOM", label: "Product destination" },
  originAreaLabel: "Public origin area",
  departureAt: departure,
  availableSeats: 1,
  totalSeats: 2,
  compensationTerms: { type: "FREE" },
  vehicleMake: null,
  vehicleModel: null,
  vehicleColor: null,
  note: null,
  hasVehiclePhoto: false,
  waypoints: [],
  createdAt: recorded,
  updatedAt: recorded,
} satisfies PublicRideV2Offer;
const participation = {
  id: "rider-participation",
  rideOfferId: offer.id,
  passengerUserId: "passenger-account",
  seatCount: 1,
  status: "ACCEPTED",
  requestedAt: recorded,
  respondedAt: recorded,
  cancelledAt: null,
  completedAt: null,
} satisfies RideParticipation;
const ownerOffer = {
  ...offer,
  driverUserId: "driver-account",
  matchEventId: null,
  originLocation: { label: "Private driver address", latitude: null, longitude: null },
  participations: [
    {
      ...participation,
      passenger: { displayName: "Signed-in Rider", username: "rider", photoUrl: null },
    },
  ],
} satisfies OwnerRideV2Offer;
const rideRequest = {
  id: "v2-request",
  kind: "V2",
  productId: "REQUEST_RIDE",
  status: "OPEN",
  destination: { type: "CUSTOM", label: "Request destination" },
  pickupAreaLabel: "Public pickup area",
  desiredDepartureAt: departure,
  passengerCount: 1,
  compensationTerms: { type: "FREE" },
  note: null,
  expiresAt: departure,
  createdAt: recorded,
  updatedAt: recorded,
} satisfies PublicRideV2Request;
const ownerRequest = {
  ...rideRequest,
  requesterUserId: "requester-account",
  matchEventId: null,
  audience: { scope: "GLOBAL" },
  pickupLocation: { label: "Private pickup address", latitude: null, longitude: null },
} satisfies OwnerRideV2Request;

function deny(status: number, code: string) {
  return Response.json({ error: { code, message: code } }, { status });
}

test("Ride details and My Rides use the actual V2 and legacy transport paths without leaking account data", async () => {
  const dom = new JSDOM("<!doctype html><html><body></body></html>", {
    url: "http://localhost/rides/mine",
  });
  for (const [key, value] of Object.entries({
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Element: dom.window.Element,
    Node: dom.window.Node,
  }))
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  const React = await import("react");
  Object.defineProperty(globalThis, "React", { value: React, configurable: true, writable: true });
  const { cleanup, fireEvent, render, within } = await import("@testing-library/react");
  const { MemoryRouter } = await import("react-router-dom");
  const { HoomaFrontendProvider } = await import("../packages/frontend/src/context");
  const { RideProductDetailPage } =
    await import("../packages/frontend/src/rides/RideProductDetailPage");
  const { RideOfferDetailPage } =
    await import("../packages/frontend/src/rides/RideOfferDetailPage");
  const { RideRequestDetailPage } =
    await import("../packages/frontend/src/rides/RideRequestDetailPage");
  const { RideMinePage } = await import("../packages/frontend/src/rides/RideMinePage");

  const paths: string[] = [];
  let role: "guest" | "driver" | "passenger" | "other-member" = "guest";
  let status: "OPEN" | "DEPARTED" | "COMPLETED" = "OPEN";
  let requestStatus: "OPEN" | "CANCELLED" = "OPEN";
  let authRequired = 0;
  const actualFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (!url.pathname.includes("/rides/")) return Response.json({ items: [] });
    const method = init?.method ?? "GET";
    const path = url.pathname;
    paths.push(`${method} ${path}${url.search}`);
    if (path.endsWith("/map-location")) return Response.json(null);
    if (path === "/api/public/v1/rides/v2/offers/v2-offer")
      return status === "OPEN"
        ? Response.json({ ...offer, status })
        : deny(404, "RIDE_OFFER_NOT_FOUND");
    if (path === "/api/v1/rides/v2/offers/v2-offer/history")
      return role === "guest"
        ? deny(401, "AUTH_REQUIRED")
        : role === "other-member"
          ? deny(404, "RIDE_OFFER_NOT_FOUND")
          : Response.json({ ...offer, status });
    if (path === "/api/v1/rides/v2/offers/v2-offer/manage")
      return role === "driver"
        ? Response.json({ ...ownerOffer, status })
        : deny(
            role === "guest" ? 401 : 403,
            role === "guest" ? "AUTH_REQUIRED" : "RIDE_OFFER_MANAGE_FORBIDDEN",
          );
    if (path === "/api/v1/rides/offers/v2-offer/origin")
      return role === "driver"
        ? Response.json(ownerOffer.originLocation)
        : deny(403, "RIDE_OFFER_ORIGIN_FORBIDDEN");
    if (path === "/api/v1/rides/offers/v2-offer/participations/me")
      return role === "passenger"
        ? Response.json(participation)
        : deny(404, "RIDE_PARTICIPATION_NOT_FOUND");
    if (path === "/api/v1/rides/participations/rider-participation/meeting-point")
      return role === "guest"
        ? deny(401, "AUTH_REQUIRED")
        : Response.json({
            label: "Accepted-only meeting point",
            participationId: participation.id,
          });
    if (method === "POST" && path === "/api/v1/rides/v2/offers/v2-offer/depart") {
      status = "DEPARTED";
      return Response.json({ ...ownerOffer, status });
    }
    if (method === "POST" && path === "/api/v1/rides/v2/offers/v2-offer/complete") {
      status = "COMPLETED";
      return Response.json({ ...ownerOffer, status });
    }
    if (path === "/api/public/v1/rides/v2/requests/v2-request")
      return requestStatus === "OPEN"
        ? Response.json(rideRequest)
        : deny(404, "RIDE_REQUEST_NOT_FOUND");
    if (path === "/api/v1/rides/v2/requests/v2-request/manage")
      return role === "driver"
        ? Response.json({ ...ownerRequest, status: requestStatus })
        : deny(
            role === "guest" ? 401 : 403,
            role === "guest" ? "AUTH_REQUIRED" : "RIDE_REQUEST_MANAGE_FORBIDDEN",
          );
    if (method === "POST" && path === "/api/v1/rides/v2/requests/v2-request/cancel") {
      requestStatus = "CANCELLED";
      return Response.json({ ...ownerRequest, status: requestStatus });
    }
    const legacyOffer = {
      ...offer,
      id: "legacy-offer",
      kind: undefined,
      productId: undefined,
      context: "GENERAL",
      destination: { type: "CUSTOM", label: "Existing legacy offer" },
    };
    if (path === "/api/public/v1/rides/offers/legacy-offer") return Response.json(legacyOffer);
    if (path === "/api/public/v1/rides/requests/legacy-request")
      return Response.json({
        ...rideRequest,
        id: "legacy-request",
        kind: undefined,
        productId: undefined,
        context: "GENERAL",
        destination: { type: "CUSTOM", label: "Existing legacy request" },
      });
    if (path === "/api/v1/rides/mine")
      return Response.json({
        offers: { items: [{ ...legacyOffer, participationCount: 0 }], nextCursor: null },
        requests: { items: [], nextCursor: null },
        participations: { items: [], nextCursor: null },
      });
    if (path === "/api/v1/rides/v2/mine/offers")
      return url.searchParams.get("cursor") === "offer-page-two"
        ? Response.json({
            items: [
              {
                ...offer,
                id: "later-offer",
                participationCount: 0,
                destination: { type: "CUSTOM", label: "Next page Ride" },
              },
            ],
            nextCursor: null,
          })
        : Response.json({
            items: [{ ...offer, status, participationCount: 1 }],
            nextCursor: "offer-page-two",
          });
    if (path === "/api/v1/rides/v2/mine/requests")
      return Response.json({
        items: [{ ...ownerRequest, status: requestStatus }],
        nextCursor: null,
      });
    if (path === "/api/v1/rides/v2/mine/participating")
      return Response.json({
        items: [{ ...participation, offer: { ...offer, id: "ridden-offer", status: "COMPLETED" } }],
        nextCursor: null,
      });
    return deny(401, "AUTH_REQUIRED");
  };
  const transport = {
    baseUrl: "http://api.test",
    onAuthenticationRequired: () => {
      authRequired++;
    },
  };
  const mount = (element: React.ReactNode, entry: string) =>
    render(
      React.createElement(
        HoomaFrontendProvider,
        { transport },
        React.createElement(MemoryRouter, { initialEntries: [entry] }, element),
      ),
    );
  const productOffer = () =>
    mount(
      React.createElement(RideProductDetailPage, { side: "offers", id: offer.id }),
      "/rides/offers/v2-offer?version=v2",
    );
  const productRequest = () =>
    mount(
      React.createElement(RideProductDetailPage, { side: "requests", id: rideRequest.id }),
      "/rides/requests/v2-request?version=v2",
    );

  try {
    const guest = productOffer();
    await guest.findByRole("heading", { name: "Product destination" });
    assert.equal(guest.queryByText("Private driver address", { exact: false }), null);
    assert.equal(guest.queryByText("Accepted-only meeting point"), null);
    assert.equal(guest.queryByText("Manage this Ride"), null);
    assert.equal(
      paths.some((route) => route.includes("/participations/rider-participation/meeting-point")),
      false,
    );
    guest.unmount();

    const guestRequest = productRequest();
    await guestRequest.findByText("Pickup area: Public pickup area");
    assert.equal(guestRequest.queryByText("Private pickup address", { exact: false }), null);
    assert.equal(guestRequest.queryByRole("button", { name: "Cancel request" }), null);
    assert.equal(authRequired, 0);
    guestRequest.unmount();

    role = "driver";
    const driver = productOffer();
    await driver.findByText("Private exact origin: Private driver address");
    await driver.findByText("Saved: Accepted-only meeting point");
    fireEvent.click(driver.getByRole("button", { name: "Confirm departure" }));
    await driver.findByRole("button", { name: "Mark Ride completed" });
    fireEvent.click(driver.getByRole("button", { name: "Mark Ride completed" }));
    await driver.findByText("Ride marked completed.");
    assert(paths.includes("POST /api/v1/rides/v2/offers/v2-offer/depart"));
    assert(paths.includes("POST /api/v1/rides/v2/offers/v2-offer/complete"));
    driver.unmount();

    role = "other-member";
    status = "DEPARTED";
    const unauthorized = productOffer();
    await unauthorized.findByText("RIDE_OFFER_NOT_FOUND");
    assert.equal(unauthorized.queryByText("Accepted-only meeting point"), null);
    assert.equal(unauthorized.queryByText("Private driver address", { exact: false }), null);
    assert.equal(unauthorized.queryByText("Manage this Ride"), null);
    unauthorized.unmount();

    role = "passenger";
    const passenger = productOffer();
    await passenger.findByText("Accepted-only meeting point");
    assert.equal(passenger.queryByText("Private driver address", { exact: false }), null);
    assert.equal(passenger.queryByText("Manage this Ride"), null);
    assert(paths.includes("GET /api/v1/rides/v2/offers/v2-offer/history"));
    passenger.unmount();

    role = "driver";
    const requestOwner = productRequest();
    await requestOwner.findByText("Private pickup: Private pickup address");
    assert.equal(requestOwner.queryByRole("link", { name: "Edit request" }), null);
    assert.equal(requestOwner.queryByRole("button", { name: "Mark matched" }), null);
    assert.equal(requestOwner.queryByRole("button", { name: "Mark fulfilled" }), null);
    fireEvent.click(requestOwner.getByRole("button", { name: "Cancel request" }));
    await requestOwner.findByText("Request a Ride · CANCELLED");
    assert(paths.includes("POST /api/v1/rides/v2/requests/v2-request/cancel"));
    requestOwner.unmount();

    const mine = mount(React.createElement(RideMinePage), "/rides/mine");
    const legacyMineOffer = await mine.findByText("Existing legacy offer");
    assert.equal(
      within(legacyMineOffer.closest("article")!)
        .getByRole("link", { name: "Manage offer" })
        .getAttribute("href"),
      "/rides/offers/legacy-offer",
    );
    assert.equal(
      paths.some((route) => route.includes("/v2/mine/")),
      false,
    );
    fireEvent.click(mine.getByRole("button", { name: "Show Ride products" }));
    const productCards = within(mine.container.querySelector("#my-ride-products") as HTMLElement);
    assert.equal(
      (await productCards.findByRole("link", { name: "Manage offer" })).getAttribute("href"),
      "/rides/offers/v2-offer?version=v2",
    );
    assert.equal(
      (await productCards.findByRole("link", { name: "Manage request" })).getAttribute("href"),
      "/rides/requests/v2-request?version=v2",
    );
    assert.equal(
      (await productCards.findByRole("link", { name: "View Ride participation" })).getAttribute(
        "href",
      ),
      "/rides/offers/ridden-offer?version=v2",
    );
    assert.equal(productCards.queryByText("Private pickup address", { exact: false }), null);
    for (const list of ["offers", "requests", "participating"])
      assert(paths.includes(`GET /api/v1/rides/v2/mine/${list}?limit=20`));
    fireEvent.click(productCards.getByRole("button", { name: "Load more ride product offers" }));
    await productCards.findByText("Next page Ride");
    assert(paths.includes("GET /api/v1/rides/v2/mine/offers?cursor=offer-page-two&limit=20"));
    mine.unmount();

    const legacyOfferView = mount(
      React.createElement(RideOfferDetailPage, { offerId: "legacy-offer" }),
      "/rides/offers/legacy-offer",
    );
    await legacyOfferView.findByRole("heading", { name: "Existing legacy offer" });
    legacyOfferView.unmount();
    const legacyRequestView = mount(
      React.createElement(RideRequestDetailPage, { requestId: "legacy-request" }),
      "/rides/requests/legacy-request",
    );
    await legacyRequestView.findByRole("heading", { name: "Existing legacy request" });
    assert(paths.includes("GET /api/public/v1/rides/offers/legacy-offer"));
    assert(paths.includes("GET /api/public/v1/rides/requests/legacy-request"));
    assert(!paths.some((route) => route.includes("/v2/") && route.includes("legacy-")));
  } finally {
    cleanup();
    globalThis.fetch = actualFetch;
    dom.window.close();
  }
});
