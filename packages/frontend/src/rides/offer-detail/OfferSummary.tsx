import { RideCard } from "../card/RideCard";
import { statusLabel, statusTone } from "../mine/ride-mine-model";
import { RideCompensationBadge } from "../RideCompensationBadge";
import { destinationLabel } from "../ride-view-model";
import type { OfferDetail } from "./useOfferDetail";

/** What everyone may know about the Ride; its driver also sees the exact start. */
export function OfferSummary({ detail }: { readonly detail: OfferDetail }) {
  const { offer, privateOrigin, vehiclePhotoUrl } = detail;
  if (!offer) return null;
  const vehicle = [offer.vehicleColor, offer.vehicleMake, offer.vehicleModel]
    .filter(Boolean)
    .join(" ");
  return (
    <RideCard
      role="DRIVER"
      title="Ride offer"
      status={{ label: statusLabel(offer.status), tone: statusTone(offer.status) }}
      origin={offer.originAreaLabel}
      stops={offer.waypoints.map((stop) => stop.areaLabel)}
      destination={destinationLabel(offer.destination)}
      departureAt={offer.departureAt}
      seats={`${offer.availableSeats} / ${offer.totalSeats} open`}
      {...(vehicle ? { subtitle: vehicle } : {})}
      {...(vehiclePhotoUrl ? { photoUrl: vehiclePhotoUrl } : {})}
      details={
        <>
          <RideCompensationBadge terms={offer.compensationTerms} />
          {offer.note ? <p dir="auto">{offer.note}</p> : null}
          {privateOrigin ? <p>Private exact origin: {privateOrigin.label}</p> : null}
        </>
      }
    />
  );
}
