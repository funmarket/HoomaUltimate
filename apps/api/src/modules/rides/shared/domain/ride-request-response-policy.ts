import type {
  RideEndpointPolicy,
  RideMatchDayLeg,
  RideRequestAudienceScope,
} from "@hooma/contracts/rides";
import type { RideRequestResponseStatus } from "@hooma/contracts/ride-request-responses";

/**
 * Match Day Ride, HOOMA Places, Pick Me Up and one-driver Requests are matched by selecting a responding
 * driver. The stored journey identity and audience decide this, never a URL or a client shortcut. Ordinary Requests keep
 * manual matching and take no driver responses.
 */
export function isDriverSelectionRequest(request: {
  readonly audienceScope: RideRequestAudienceScope;
  readonly matchDayLeg?: RideMatchDayLeg | null;
  readonly endpointPolicy?: RideEndpointPolicy | null;
}): boolean {
  return (
    request.audienceScope === "DRIVER" ||
    request.matchDayLeg != null ||
    request.endpointPolicy != null
  );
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
