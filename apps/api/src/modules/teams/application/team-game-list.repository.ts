import type { TeamGameSpectatorSummary } from "@hooma/contracts";

export interface TeamGameListItem {
  readonly id: string;
  readonly kind: "CHALLENGE" | "INTERNAL";
  readonly format: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly scheduledAt: Date | null;
  readonly endsAt: Date | null;
  readonly venueName: string | null;
  readonly homeTeam: { readonly id: string; readonly name: string };
  readonly awayTeam: { readonly id: string; readonly name: string };
}

export interface TeamGameListRepository {
  /** Games where the Team is either side: unscheduled first, then latest kickoff first. No lineup, squad, check-in or chat data. */
  listForTeam(teamId: string, limit: number): Promise<TeamGameListItem[]>;
  listForSpectator(
    cursor: TeamGameSpectatorCursor | null,
    limit: number,
  ): Promise<
    {
      game: TeamGameSpectatorSummary;
      createdAt: Date;
    }[]
  >;
  getForSpectator(gameId: string): Promise<TeamGameSpectatorSummary | null>;
}

export interface TeamGameSpectatorCursor {
  createdAt: Date;
  id: string;
}
