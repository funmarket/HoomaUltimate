import type { RideRequestForOwner } from "@hooma/contracts/rides";
import type { createRideApi } from "../api";
import { destinationFormState, type DestinationFormState } from "../ride-view-model";

export const PAST_ROUTE_ERROR = "Your past route could not be filled in. Enter it below.";

/** A past Ride whose route starts a new request: the member's own request, or a trip they joined. */
interface PastRouteSource {
  readonly kind: "request" | "trip";
  readonly id: string;
}

interface PastRoute {
  readonly destination: DestinationFormState;
  readonly direction: "TO" | "FROM";
  readonly areaLabel: string;
  /** The member's own request, whose exact pickup is theirs to reuse. */
  readonly request?: RideRequestForOwner;
}

export function pastRouteFromQuery(): PastRouteSource | null {
  const query = new URLSearchParams(window.location.search);
  const request = query.get("again");
  if (request) return { kind: "request", id: request };
  const trip = query.get("trip");
  return trip ? { kind: "trip", id: trip } : null;
}

export async function readPastRoute(
  api: ReturnType<typeof createRideApi>,
  source: PastRouteSource,
): Promise<PastRoute> {
  if (source.kind === "trip") {
    const offer = await api.getAuthorizedOfferHistory(source.id);
    return {
      destination: destinationFormState(offer.destination),
      direction: "TO",
      areaLabel: offer.originAreaLabel,
    };
  }
  const request = await api.manageRequest(source.id);
  return {
    destination: destinationFormState(request.destination, request.customDestinationLocation),
    direction:
      request.matchDayLeg === "OFF_GAME" || request.endpointPolicy === "HOOMA_PLACE_PICKUP"
        ? "FROM"
        : "TO",
    areaLabel: request.pickupAreaLabel,
    request,
  };
}
