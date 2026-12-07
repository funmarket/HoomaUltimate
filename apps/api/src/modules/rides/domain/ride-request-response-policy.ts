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

/**
 * The selected driver of a Request is live from acceptance until the owner fulfils or cancels it:
 * the response is ACCEPTED and the Request is still MATCHED. No clock term applies. Only this state
 * keeps a Request past its original expiry; it never reopens discovery or further acceptance.
 */
export function isSelectedResponseLive(input: {
  readonly responseStatus: RideRequestResponseStatus;
  readonly requestStatus: string;
}): boolean {
  return input.responseStatus === "ACCEPTED" && input.requestStatus === "MATCHED";
}
