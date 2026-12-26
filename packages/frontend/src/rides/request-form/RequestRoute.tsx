import type { ReactNode } from "react";
import { RideDestinationFields } from "../RideDestinationFields";
import type { DestinationFormState } from "../ride-view-model";
import { CurrentLocationPickup } from "./CurrentLocationPickup";
import type { RequestJourney } from "./RequestDirection";
import { RequestPickupFields } from "./RequestPickupFields";
import type { useRequestPickup } from "./useRequestPickup";

/** A venue journey names its direction; Pick Me Up and the ordinary request need no heading. */
function journeyHeading({ direction, hoomaPlaces, matchDayRide, pickMeUp }: RequestJourney) {
  if (pickMeUp) return null;
  if (hoomaPlaces) return direction === "TO" ? "RIDE TO HOOMA PLACES" : "PICK UP FROM HOOMA PLACES";
  if (matchDayRide) return direction === "TO" ? "TO THE GAME" : "OFF THE GAME";
  return null;
}

/** Where the Ride starts and ends. A venue journey asks for the venue first. */
export function RequestRoute({
  journey,
  pickup,
  oneDriver,
  destination,
  onDestination,
  destinationLabel,
  footballScoped,
  teams,
}: {
  readonly journey: RequestJourney;
  readonly pickup: ReturnType<typeof useRequestPickup>;
  readonly oneDriver: boolean;
  readonly destination: DestinationFormState;
  readonly onDestination: (destination: DestinationFormState) => void;
  readonly destinationLabel: string | undefined;
  readonly footballScoped: boolean;
  /** The optional match, shown right after the stadium it belongs to. */
  readonly teams: ReactNode;
}) {
  const { direction, hoomaPlaces, matchDayRide, pickMeUp } = journey;
  const venueFirst = hoomaPlaces || matchDayRide;
  const heading = journeyHeading(journey);
  const ordinaryPickup = (
    <RequestPickupFields part="ordinary" oneDriver={oneDriver} pickup={pickup} {...journey} />
  );
  return (
    <>
      {heading ? <h2 className="ride-heading">{heading}</h2> : null}
      {pickMeUp ? (
        <CurrentLocationPickup pickMeUp={pickup.currentPosition} pickupLocation={pickup.location} />
      ) : null}
      <RequestPickupFields part="venue" oneDriver={oneDriver} pickup={pickup} {...journey} />
      {direction === "FROM" ? teams : null}
      {venueFirst ? null : ordinaryPickup}
      <RideDestinationFields
        destination={destination}
        onChange={onDestination}
        destinationPolicy={
          direction !== "TO"
            ? undefined
            : hoomaPlaces
              ? "placeOrEvent"
              : matchDayRide
                ? "pitchOrStadium"
                : undefined
        }
        footballScoped={footballScoped && !venueFirst && !pickMeUp}
        destinationLabel={destinationLabel}
      />
      {direction === "TO" ? teams : null}
      {venueFirst ? ordinaryPickup : null}
    </>
  );
}
