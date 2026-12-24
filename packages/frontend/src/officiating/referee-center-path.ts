import type { RefereeFixtureContext } from "@hooma/contracts/officiating";

/** Every Center destination uses the same owning route as the direct sporting entry. */
export function refereeFixtureHref(context: RefereeFixtureContext): string {
  switch (context.type) {
    case "TOURNAMENT":
      return `/tournaments/${encodeURIComponent(context.tournamentId)}/matches/${encodeURIComponent(context.matchId)}`;
    case "TEAM_GAME":
      return `/teams/games/${encodeURIComponent(context.gameId)}/referee`;
    case "PLAY":
      return `/events/${encodeURIComponent(context.eventId)}/referee`;
    case "PRIVATE":
      return `/referee/private/${encodeURIComponent(context.fixtureId)}`;
  }
}

/** Local calendar day, never the UTC slice of an instant. */
export function refereeLocalDay(date: Date): string {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}
