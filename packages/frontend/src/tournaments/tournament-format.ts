import { FOOTBALL_FORMAT_PLAYER_COUNTS } from "@hooma/contracts";
import type { TournamentDetail, TournamentSummary } from "@hooma/contracts/tournaments";

export function formatLabel(format: TournamentSummary["format"]): string {
  return `${FOOTBALL_FORMAT_PLAYER_COUNTS[format]}-a-side`;
}

export function statusLabel(status: TournamentSummary["status"]): string {
  return {
    REGISTRATION_OPEN: "Registration open",
    IN_PROGRESS: "In progress",
    COMPLETED: "Finished",
    CANCELLED: "Cancelled",
  }[status];
}

/** "Final", "Semi-final", "Quarter-final", then "Round n" counted from the first round. */
export function roundLabel(round: number, totalRounds: number): string {
  const fromEnd = totalRounds - round;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "Semi-finals";
  if (fromEnd === 2) return "Quarter-finals";
  return `Round ${round}`;
}

export function groupRounds(matches: TournamentDetail["matches"]) {
  const rounds = new Map<number, TournamentDetail["matches"]>();
  for (const match of matches) rounds.set(match.round, [...(rounds.get(match.round) ?? []), match]);
  return [...rounds.entries()].sort(([a], [b]) => a - b);
}
