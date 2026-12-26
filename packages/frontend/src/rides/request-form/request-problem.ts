import type { DestinationFormState } from "../ride-view-model";
import type { RequestJourney } from "./RequestDirection";
import type { useTripDriver } from "./TripDriver";
import type { useRequestAudience } from "./useRequestAudience";
import type { useRequestPickup } from "./useRequestPickup";

/** What still stops this request from being sent, in the passenger's words, or null. */
export function requestProblem({
  tripDriver,
  audience,
  pickup,
  destination,
  direction,
  matchDayRide,
  pickMeUp,
}: Omit<RequestJourney, "hoomaPlaces"> & {
  readonly tripDriver: ReturnType<typeof useTripDriver>;
  readonly audience: ReturnType<typeof useRequestAudience>;
  readonly pickup: ReturnType<typeof useRequestPickup>;
  readonly destination: DestinationFormState;
}): string | null {
  if (tripDriver && tripDriver.status !== "ready")
    return "This driver cannot be asked for a trip right now.";
  if (audience.invalid) return audience.blockReason();
  if (pickup.mode !== "MANUAL" && pickup.submission() === null)
    return "Choose the pickup before saving this Ride request.";
  // A Match Day stadium, as destination or Off The Game pickup, needs a confirmed map point.
  if (
    matchDayRide &&
    direction === "TO" &&
    destination.type === "CUSTOM" &&
    !destination.customDestinationLocation
  )
    return "Confirm the stadium on the map before saving this Match Day Ride request.";
  if (matchDayRide && direction === "FROM" && pickup.mode === "MANUAL" && !pickup.location)
    return "Confirm the stadium pickup on the map before saving this Match Day Ride request.";
  if (
    pickMeUp &&
    (pickup.currentPosition.status === "locating" ||
      pickup.currentPosition.candidate ||
      !pickup.location)
  )
    return "Confirm your current location as the pickup point before sharing this Ride request.";
  return null;
}
