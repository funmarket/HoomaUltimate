import type { RideDestinationInput, RideMatchDayLeg, RideTeams } from "@hooma/contracts/rides";
import { RideError } from "../../shared/domain/ride-error.js";

/** The parts of a resolved journey that decide whether its Match Day venue is a stadium. */
export interface RideTeamsJourney {
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly destination: Pick<RideDestinationInput, "type">;
  readonly pickup: { readonly kind: "NONE" | "MANUAL" | "PLACE" | "EVENT" } | null;
}

function isStadiumJourney(journey: RideTeamsJourney): boolean {
  if (journey.matchDayLeg === "TO_GAME") return journey.destination.type === "CUSTOM";
  if (journey.matchDayLeg === "OFF_GAME") return journey.pickup?.kind === "MANUAL";
  return false;
}

/**
 * The teams to store for a Request. Only a stadium has them: a HOOMA pitch, a watch Event and an
 * ordinary ride name their own venue. `undefined` leaves the stored teams as they are; `null`
 * clears them, so teams never outlive the stadium they were entered for.
 */
export function resolveRideRequestTeams(
  journey: RideTeamsJourney,
  teams: RideTeams | null | undefined,
): RideTeams | null | undefined {
  if (isStadiumJourney(journey)) return teams;
  if (teams) {
    throw new RideError(
      "RIDE_TEAMS_STADIUM_ONLY",
      "Teams can be added only to a Match Day ride to or from a stadium",
    );
  }
  return null;
}
