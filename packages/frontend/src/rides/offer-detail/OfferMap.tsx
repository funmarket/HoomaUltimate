import { useEffect, useRef } from "react";
import { RideOfferLocationMap } from "../RideOfferLocationMap";
import { RidePlannedRoute } from "../RidePlannedRoute";
import { RideVenueDirections } from "../RideVenueDirections";
import { destinationLabel } from "../ride-view-model";
import { useRideMapRoute } from "../useRideMapRoute";
import type { OfferDetail } from "./useOfferDetail";

/**
 * Why an Offer is no longer publicly bookable, from the status already loaded: wording only. An OPEN or
 * FULL Offer here is past its pickup time; a DEPARTED one is underway and keeps its private coordination.
 */
function closedOfferNotice(status: string): string {
  if (status === "DEPARTED") return "Ride underway. New bookings are closed.";
  if (status === "OPEN" || status === "FULL") return "New bookings are closed.";
  return "This Ride is closed. Authorized history remains available.";
}

/**
 * The Ride's one map: the destination, the start and stops for those who may see them, and any
 * route calculated below it. Once the Ride cannot be booked the reason shows, and the map stays
 * only for a driver who can still plan the route.
 */
export function OfferMap({ detail }: { readonly detail: OfferDetail }) {
  const { offer, ownerOffer, beforeDeparture, mapLocation, mapPreviewUrl, journeyPoints } = detail;
  const route = useRideMapRoute();
  const map = useRef<HTMLElement>(null);
  useEffect(() => {
    if (route.geometry) map.current?.scrollIntoView?.({ behavior: "smooth", block: "nearest" });
  }, [route.geometry]);
  if (!offer) return null;
  const canPlan = Boolean(ownerOffer) && ["OPEN", "FULL", "DEPARTED"].includes(offer.status);
  const notice = beforeDeparture ? null : (
    <p className="ride-state">{closedOfferNotice(offer.status)}</p>
  );
  if (!beforeDeparture && !canPlan) return notice;
  return (
    <>
      {notice}
      <div className="ride-card">
        <figure className="ride-map" ref={map}>
          <RideOfferLocationMap
            label={destinationLabel(offer.destination)}
            location={mapLocation}
            fallbackUrl={mapPreviewUrl}
            points={journeyPoints}
            routeGeometry={route.geometry}
          />
          <figcaption>
            {journeyPoints.length
              ? "The start and stops show only to the driver and accepted passengers."
              : "Approximate destination only. Exact meeting points stay private."}
          </figcaption>
        </figure>
        {ownerOffer && canPlan ? (
          <RidePlannedRoute
            offerId={offer.id}
            onRoute={route.showPlanned}
            journeyKey={JSON.stringify([
              offer.status,
              offer.departureAt,
              offer.destination,
              ownerOffer.originLocation ?? null,
              ownerOffer.customDestinationLocation ?? null,
              journeyPoints,
            ])}
          />
        ) : null}
        {beforeDeparture ? (
          <RideVenueDirections
            target={{ kind: "offer", id: offer.id }}
            onRoute={route.showDestination}
          />
        ) : null}
      </div>
    </>
  );
}
