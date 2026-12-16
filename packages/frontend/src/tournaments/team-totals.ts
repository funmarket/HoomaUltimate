import type { TournamentTeamFacts } from "@hooma/contracts/tournaments";

export interface SideTotals {
  readonly appearances: number;
  readonly goals: number;
  readonly assists: number;
  readonly yellowCards: number;
  readonly redCards: number;
  readonly fouls: number;
}

/**
 * One side's totals from the confirmed player rows of a tracked fixture. Only confirmed rows are summed: a player
 * without a row did not feature, so contributes nothing, and a confirmed zero adds zero.
 */
export function teamTotals(facts: TournamentTeamFacts, entryId: string | null): SideTotals {
  const rows = facts.players.filter((player) => entryId !== null && player.teamEntryId === entryId);
  return {
    appearances: rows.filter((player) => player.appearance).length,
    assists: rows.reduce((sum, player) => sum + (player.assists ?? 0), 0),
    goals: rows.reduce((sum, player) => sum + player.goals, 0),
    yellowCards: rows.reduce((sum, player) => sum + player.yellowCards, 0),
    redCards: rows.reduce((sum, player) => sum + player.redCards, 0),
    fouls: rows.reduce((sum, player) => sum + player.fouls, 0),
  };
}
