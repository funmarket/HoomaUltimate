import type { ProjectedFact } from "../domain/official-facts.js";

/**
 * Officiating hands off official results to their context owner. The Tournament adapter calls the Tournament service,
 * which owns the result, the bracket advancement and the confirmed-fact projection in one transaction.
 * A replay with the same reportRef applies nothing new.
 */
export interface OfficialResultWriter {
  apply(input: {
    context:
      | { type: "TOURNAMENT"; tournamentId: string; matchId: string }
      | { type: "TEAM_GAME"; gameId: string }
      | { type: "PRIVATE"; fixtureId: string }
      | { type: "PLAY"; eventId: string };
    homeScore: number;
    awayScore: number;
    reportRef: string;
    shootout?: { home: number; away: number };
    advancement?: {
      winnerSide: "HOME" | "AWAY";
      method: "ADVANCEMENT_BETTER_STATS" | "ADVANCEMENT_COIN_TOSS" | "ADVANCEMENT_REFEREE_DECISION";
    };
    recordedByUserId: string;
    facts: readonly ProjectedFact[];
  }): Promise<void>;
  /** A known owner rejection guarantees that the result was not applied. */
  isRefusal(error: unknown): boolean;
}
