import type { RideDestinationSummary, RideMine, RideRequestForOwner } from "@hooma/contracts/rides";
import { destinationLabel } from "../ride-view-model";

/** One route the member already travelled or asked for, and the form that starts it again. */
export interface PastRide {
  readonly key: string;
  readonly role: "PASSENGER" | "DRIVER";
  readonly origin: string;
  readonly destination: string;
  readonly departureAt: string;
  readonly href: string;
}

const MAX_SUGGESTIONS = 10;

/** The create shortcut whose rules the past request followed, so the new one follows them too. */
function requestShortcut(request: RideRequestForOwner): string {
  if (request.matchDayLeg) return "match-day";
  if (request.endpointPolicy === "CURRENT_LOCATION_PICKUP") return "pick-me-up";
  return request.endpointPolicy ? "hooma-places" : "";
}

function requestAgainHref(request: RideRequestForOwner): string {
  const shortcut = requestShortcut(request);
  return `/rides/request?${new URLSearchParams({
    context: request.context,
    ...(shortcut ? { shortcut } : {}),
    again: request.id,
  }).toString()}`;
}

/** An Event that took place cannot be travelled to again, so its route is not suggested. */
const repeatable = (destination: RideDestinationSummary) => destination.type !== "EVENT";

/**
 * Past routes from the member's own Ride history, the most recent first and each route once: Rides
 * asked for, trips joined and seats offered. Cancelled, declined and still-coming Rides are left out.
 */
export function pastRides(mine: RideMine, now: number): readonly PastRide[] {
  const past = (departureAt: string) => Date.parse(departureAt) <= now;
  const rides: PastRide[] = [
    ...mine.requests.items
      .filter(
        (request) =>
          request.status !== "CANCELLED" &&
          past(request.desiredDepartureAt) &&
          repeatable(request.destination) &&
          !request.pickupEventId,
      )
      .map((request): PastRide => ({
        key: `request:${request.id}`,
        role: "PASSENGER",
        origin: request.pickupAreaLabel,
        destination: destinationLabel(request.destination),
        departureAt: request.desiredDepartureAt,
        href: requestAgainHref(request),
      })),
    ...mine.participations.items
      .filter(
        ({ status, offer }) =>
          (status === "ACCEPTED" || status === "COMPLETED") &&
          past(offer.departureAt) &&
          repeatable(offer.destination),
      )
      .map(({ id, offer }): PastRide => ({
        key: `trip:${id}`,
        role: "PASSENGER",
        origin: offer.originAreaLabel,
        destination: destinationLabel(offer.destination),
        departureAt: offer.departureAt,
        href: `/rides/request?${new URLSearchParams({ context: offer.context, trip: offer.id }).toString()}`,
      })),
    ...mine.offers.items
      .filter(
        (offer) =>
          offer.status !== "CANCELLED" && past(offer.departureAt) && repeatable(offer.destination),
      )
      .map((offer): PastRide => ({
        key: `offer:${offer.id}`,
        role: "DRIVER",
        origin: offer.originAreaLabel,
        destination: destinationLabel(offer.destination),
        departureAt: offer.departureAt,
        href: `/rides/offers/new?${new URLSearchParams({ context: offer.context, again: offer.id }).toString()}`,
      })),
  ].sort((left, right) => Date.parse(right.departureAt) - Date.parse(left.departureAt));

  const routes = new Set<string>();
  return rides
    .filter((ride) => {
      const route = JSON.stringify([ride.role, ride.origin, ride.destination]).toLowerCase();
      return routes.has(route) ? false : Boolean(routes.add(route));
    })
    .slice(0, MAX_SUGGESTIONS);
}
