import type { RideV2TripInput } from "@hooma/contracts/ride-products";
import { rideLocationReverseInputSchema } from "@hooma/contracts/rides";
import type { EligibleFootballVenue } from "../../places/application/football-venue.reader.js";
import { RidePolicyError } from "./ride-policy.js";

type PlaceFacts = {
  readonly placeId: string;
  readonly moderationStatus: "PENDING" | "APPROVED" | "REJECTED";
  readonly archived: boolean;
  readonly latitude: number | null;
  readonly longitude: number | null;
};

type MatchFacts = {
  readonly eventId: string;
  readonly status: string;
  readonly viewerCanAccess: boolean;
  readonly placeId: string | null;
};

/** Trusted application inputs for the selected IDs, never supplied by the product command. */
export type RideV2EligibilityFacts = {
  readonly place?: PlaceFacts | null;
  readonly footballVenue?: EligibleFootballVenue | null;
  readonly match?: MatchFacts | null;
};

export function assertRideV2DestinationEligibility(
  trip: RideV2TripInput,
  strategy: "FOOTBALL_VENUE" | "HOOMA_PLACE" | "ARBITRARY",
  facts: RideV2EligibilityFacts,
): void {
  const { destination, matchEventId } = trip;
  if (destination.type === "CUSTOM") {
    return;
  }

  const { place, footballVenue, match } = facts;
  if (
    !place ||
    place.placeId !== destination.placeId ||
    place.moderationStatus !== "APPROVED" ||
    place.archived !== false
  ) {
    throw new RidePolicyError(
      "RIDE_CANONICAL_PLACE_UNAVAILABLE",
      "Selected Place is not an approved active canonical Place",
    );
  }
  const noCoordinates = place.latitude == null && place.longitude == null;
  if (
    !(strategy === "ARBITRARY" && noCoordinates) &&
    !rideLocationReverseInputSchema.safeParse({
      latitude: place.latitude,
      longitude: place.longitude,
    }).success
  ) {
    throw new RidePolicyError(
      "RIDE_COORDINATE_PAIR_INVALID",
      "Selected Place must have a valid coordinate pair",
    );
  }

  if (
    strategy === "FOOTBALL_VENUE" &&
    (!footballVenue ||
      footballVenue.placeId !== place.placeId ||
      footballVenue.latitude !== place.latitude ||
      footballVenue.longitude !== place.longitude ||
      (footballVenue.pitch !== true && footballVenue.stadium !== true))
  ) {
    throw new RidePolicyError(
      "RIDE_FOOTBALL_VENUE_INELIGIBLE",
      "Selected Place is not an eligible football venue",
    );
  }

  if (matchEventId == null) return;
  if (!match || match.eventId !== matchEventId || match.status !== "PUBLISHED") {
    throw new RidePolicyError("RIDE_MATCH_CONTEXT_INVALID", "Match context is not valid");
  }
  // Do not return a venue mismatch for an Event the viewer cannot access.
  if (match.viewerCanAccess !== true) {
    throw new RidePolicyError("RIDE_MATCH_INACCESSIBLE", "Match context is not accessible");
  }
  if (!match.placeId) {
    throw new RidePolicyError("RIDE_MATCH_CONTEXT_INVALID", "Match has no canonical Place");
  }
  if (match.placeId !== place.placeId) {
    throw new RidePolicyError(
      "RIDE_MATCH_VENUE_MISMATCH",
      "Match and destination must share a Place",
    );
  }
}
