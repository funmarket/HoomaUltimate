// What this does: decides whether a Team may take part in a Team-v-Team Challenge of a format.
// Key invariant: at least five active players plus a latest published lineup of exactly that
// format whose starters are distinct, current active players of the same Team.
// Explicitly out of scope: persistence, Team discovery (never filtered by readiness) and guests.
import { FOOTBALL_FORMAT_PLAYER_COUNTS, type FootballFormatInput } from "@hooma/contracts";

export const MIN_ACTIVE_PLAYERS_FOR_CHALLENGE = 5;

export type TeamReadinessReason =
  "ROSTER_BELOW_MINIMUM" | "NO_PUBLISHED_LINEUP" | "LINEUP_INCOMPLETE" | "LINEUP_PLAYER_INACTIVE";

export interface TeamReadinessFacts {
  /** Ids of the Team's current active TeamPlayer rows. */
  readonly activePlayerIds: readonly string[];
  /** Starter slots (TeamPlayer id or null) of the latest published lineup for the format, or null. */
  readonly publishedStarters: readonly (string | null)[] | null;
}

export interface TeamReadiness {
  readonly ready: boolean;
  readonly reasons: readonly TeamReadinessReason[];
}

export function evaluateTeamReadiness(
  format: FootballFormatInput,
  facts: TeamReadinessFacts,
): TeamReadiness {
  const reasons: TeamReadinessReason[] = [];
  const active = new Set(facts.activePlayerIds);
  if (active.size < MIN_ACTIVE_PLAYERS_FOR_CHALLENGE) reasons.push("ROSTER_BELOW_MINIMUM");
  if (!facts.publishedStarters) {
    reasons.push("NO_PUBLISHED_LINEUP");
  } else {
    const starters = facts.publishedStarters;
    const ids = starters.filter((id): id is string => id !== null);
    if (
      starters.length !== FOOTBALL_FORMAT_PLAYER_COUNTS[format] ||
      ids.length !== starters.length ||
      new Set(ids).size !== ids.length
    ) {
      reasons.push("LINEUP_INCOMPLETE");
    } else if (ids.some((id) => !active.has(id))) {
      reasons.push("LINEUP_PLAYER_INACTIVE");
    }
  }
  return { ready: reasons.length === 0, reasons };
}

const REASON_TEXT: Readonly<Record<TeamReadinessReason, string>> = {
  ROSTER_BELOW_MINIMUM: "needs at least five active players",
  NO_PUBLISHED_LINEUP: "has no published lineup for this format",
  LINEUP_INCOMPLETE: "has a published lineup that is not fully assigned",
  LINEUP_PLAYER_INACTIVE: "has a published lineup with a player who is no longer active",
};

export function describeReadiness(reasons: readonly TeamReadinessReason[]): string {
  return reasons.map((reason) => REASON_TEXT[reason]).join("; ");
}
