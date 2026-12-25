import type { PublicRideRequest } from "@hooma/contracts/rides";
import { RideCompensationBadge } from "../RideCompensationBadge";
import { destinationLabel, formatRideTime } from "../ride-view-model";
import { useRideText } from "../use-ride-text";
import { RideTripCard } from "./RideTripCard";

export function RideRequestTripCard({ request }: { readonly request: PublicRideRequest }) {
  const { t, language } = useRideText();
  const passengers = t(request.passengerCount === 1 ? "passengerOne" : "passengers", {
    count: request.passengerCount,
  });
  const teams = request.teams ? `${request.teams.teamA} – ${request.teams.teamB}` : null;
  return (
    <RideTripCard
      href={`/rides/requests/${encodeURIComponent(request.id)}`}
      time={formatRideTime(request.desiredDepartureAt, language)}
      terms={
        <RideCompensationBadge terms={request.compensationTerms} mode="request" translate={t} />
      }
      from={t("pickup", { area: request.pickupAreaLabel })}
      destination={destinationLabel(request.destination)}
      detail={teams ? `${passengers} · ${teams}` : passengers}
    />
  );
}
