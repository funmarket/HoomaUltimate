/** A signed-in spectator's view. Privileged match data is not part of this contract. */
export interface TeamGameSpectatorSummary {
  id: string;
  format: string;
  status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  scheduledAt: string | null;
  homeTeam: { id: string; name: string; badgeUrl: string | null };
  awayTeam: { id: string; name: string; badgeUrl: string | null };
  place: { id: string; name: string } | null;
  officialScore: { homeScore: number; awayScore: number } | null;
}

export interface TeamGameSpectatorPage {
  games: TeamGameSpectatorSummary[];
  nextCursor: string | null;
}
