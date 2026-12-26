import { DeferredOsmRasterMap } from "../../maps/DeferredOsmRasterMap";
import { RideCard } from "../card/RideCard";
import { seatsLabel, statusLabel, statusTone } from "../mine/ride-mine-model";
import { RideCompensationBadge } from "../RideCompensationBadge";
import { RideRequestDestinationMap } from "../RideRequestDestinationMap";
import { RideVenueDirections } from "../RideVenueDirections";
import { destinationLabel, rideDirectionLabel, teamsLabel } from "../ride-view-model";
import { useRideMapRoute } from "../useRideMapRoute";
import type { RequestDetail } from "./useRequestDetail";

/** What the passenger asked for; the passenger also sees their own private pickup. */
export function RequestSummary({ detail }: { readonly detail: RequestDetail }) {
  const { item, ownerItem, privatePickupPoint } = detail;
  const route = useRideMapRoute();
  if (!item) return null;
  const direction = rideDirectionLabel(item);
  return (
    <>
      <RideCard
        role="PASSENGER"
        title="Ride request"
        status={{ label: statusLabel(item.status), tone: statusTone(item.status) }}
        origin={item.pickupAreaLabel}
        destination={destinationLabel(item.destination)}
        departureAt={item.desiredDepartureAt}
        seats={seatsLabel(item.passengerCount)}
        {...(direction ? { subtitle: direction } : {})}
        details={
          <>
            <RideCompensationBadge terms={item.compensationTerms} mode="request" />
            {item.teams ? <p dir="auto">Match: {teamsLabel(item.teams)}</p> : null}
            {item.note ? <p dir="auto">{item.note}</p> : null}
            {ownerItem?.pickupLocation ? (
              <p>Private pickup: {ownerItem.pickupLocation.label}</p>
            ) : null}
          </>
        }
      />
      {privatePickupPoint ? (
        <DeferredOsmRasterMap
          latitude={privatePickupPoint.latitude}
          longitude={privatePickupPoint.longitude}
          label="Private pickup point"
          failureFallback={<p className="osm-map-message">Private pickup map unavailable.</p>}
        />
      ) : null}
      {item.destinationLocation ? (
        <div className="ride-card">
          <RideRequestDestinationMap
            location={item.destinationLocation}
            routeGeometry={route.geometry}
          />
          <RideVenueDirections
            target={{ kind: "request", id: item.id }}
            onRoute={route.showDestination}
          />
        </div>
      ) : null}
    </>
  );
}
