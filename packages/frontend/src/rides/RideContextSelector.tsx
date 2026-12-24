import type { RideContext } from "@hooma/contracts/rides";

/**
 * The Ride context a link carries (`?context=`). The Matchday/Anywhere choice is no longer shown on
 * the create forms: a shortcut names its own journey, and an ordinary Ride is GENERAL unless a
 * football-scoped link or the Match Day shortcut says otherwise.
 */
export function initialRideContext(): RideContext {
  return rideContextFromQuery() ?? "GENERAL";
}

export function rideContextFromQuery(): RideContext | undefined {
  const value = new URLSearchParams(window.location.search).get("context");
  return value === "GENERAL" || value === "MATCHDAY" ? value : undefined;
}

export function contextQuery(context: RideContext | undefined): string {
  return context ? `?context=${context}` : "";
}
