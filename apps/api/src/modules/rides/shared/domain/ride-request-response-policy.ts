import type { RideEndpointPolicy, RideMatchDayLeg } from "@hooma/contracts/rides";
import type { RideRequestResponseStatus } from "@hooma/contracts/ride-request-responses";

/**
 * Match Day Ride, HOOMA Places and Pick Me Up Requests are matched by selecting a responding driver.
 * The stored journey identity decides this, never a URL or a client shortcut. Ordinary Requests keep
 * manual matching and take no driver responses.
 */
export function isDriverSelectionRequest(journey: {
  readonly matchDayLeg?: RideMatchDayLeg | null;
  readonly endpointPolicy?: RideEndpointPolicy | null;
}): boolean {
  return journey.matchDayLeg != null || journey.endpointPolicy != null;
}

const rideRequestResponseTransitions: Record<
  RideRequestResponseStatus,
  readonly RideRequestResponseStatus[]
> = {
  OFFERED: ["ACCEPTED", "REJECTED"],
  ACCEPTED: [],
  REJECTED: [],
};

export function canTransitionRideRequestResponseStatus(
  from: RideRequestResponseStatus,
  to: RideRequestResponseStatus,
): boolean {
  return rideRequestResponseTransitions[from].includes(to);
}
