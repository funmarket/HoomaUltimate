import { Link } from "react-router-dom";
import { useRideText, rideOfferStatusKey } from "./use-ride-text";
import type { PublicRideOffer } from "@hooma/contracts/rides";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { destinationLabel, formatRideTime } from "./ride-view-model";

export function RideOfferCard({
  offer,
  photoUrl,
}: {
  readonly offer: PublicRideOffer;
  readonly photoUrl: string;
}) {
  const { t, language } = useRideText();
  return (
    <Link className="ride-offer-card panel" to={`/rides/offers/${offer.id}`}>
      <div className="ride-offer-card__media">
        {offer.hasVehiclePhoto ? <img src={photoUrl} alt="" loading="lazy" /> : <span>RIDE</span>}
      </div>
      <div>
        <p className="eyebrow">{t(rideOfferStatusKey[offer.status])}</p>
        <h2>{destinationLabel(offer.destination)}</h2>
        <p>{formatRideTime(offer.departureAt, language)}</p>
        <small dir="auto">
          {t("seatsOpen", {
            area: offer.originAreaLabel,
            available: offer.availableSeats,
            total: offer.totalSeats,
          })}
        </small>
        <RideCompensationBadge terms={offer.compensationTerms} translate={t} />
      </div>
    </Link>
  );
}
