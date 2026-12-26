import { RideOfferLocationMap } from "../RideOfferLocationMap";
import { RideVenueDirections } from "../RideVenueDirections";
import { destinationLabel } from "../ride-view-model";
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
 * The destination map, with the start and stops for those who may see them, while the
 * Ride can still be booked, and the reason once it cannot.
 */
export function OfferMap({ detail }: { readonly detail: OfferDetail }) {
  const { offer, beforeDeparture, mapLocation, mapPreviewUrl, journeyPoints } = detail;
  if (!offer) return null;
  if (!beforeDeparture) return <p className="ride-state">{closedOfferNotice(offer.status)}</p>;
  return (
    <div className="ride-card">
      <figure className="ride-map">
        <RideOfferLocationMap
          label={destinationLabel(offer.destination)}
          location={mapLocation}
          fallbackUrl={mapPreviewUrl}
          points={journeyPoints}
        />
        <figcaption>
          {journeyPoints.length
            ? "The start and stops show only to the driver and accepted passengers."
            : "Approximate destination only. Exact meeting points stay private."}
        </figcaption>
      </figure>
      <RideVenueDirections target={{ kind: "offer", id: offer.id }} />
    </div>
  );
}
