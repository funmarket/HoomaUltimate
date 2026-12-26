import type { PublicRideOffer } from "@hooma/contracts/rides";
import { RideTripCard } from "./card/RideTripCard";
import { RideCompensationBadge } from "./RideCompensationBadge";
import { destinationLabel, formatRideTime } from "./ride-view-model";
import { rideOfferStatusKey, useRideText } from "./use-ride-text";

export function RideOfferCard({
  offer,
  photoUrl,
}: {
  readonly offer: PublicRideOffer;
  readonly photoUrl: string;
}) {
  const { t, language } = useRideText();
  const seats = t(offer.availableSeats === 1 ? "seatOne" : "seats", {
    count: offer.availableSeats,
  });
  const vehicle = [offer.vehicleColor, offer.vehicleMake, offer.vehicleModel]
    .filter(Boolean)
    .join(" ");
  return (
    <RideTripCard
      href={`/rides/offers/${offer.id}`}
      time={formatRideTime(offer.departureAt, language)}
      terms={<RideCompensationBadge terms={offer.compensationTerms} translate={t} />}
      from={t("from", { area: offer.originAreaLabel })}
      destination={destinationLabel(offer.destination)}
      detail={vehicle ? `${seats} · ${vehicle}` : seats}
      {...(offer.status === "OPEN" ? {} : { status: t(rideOfferStatusKey[offer.status]) })}
      {...(offer.hasVehiclePhoto ? { photo: { src: photoUrl, label: t("vehiclePhoto") } } : {})}
    />
  );
}
