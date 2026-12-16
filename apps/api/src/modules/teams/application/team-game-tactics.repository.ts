import type { TeamGameFormationInput, TeamGameSide } from "@hooma/contracts/team-games";

export interface TeamGameTacticsGame {
  readonly id: string;
  readonly kind: "CHALLENGE" | "INTERNAL";
  readonly format: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export interface TeamGameTacticsRepository {
  getGame(gameId: string): Promise<TeamGameTacticsGame | null>;
  /** Both sides' squads and latest current formation, bench included. */
  readSides(gameId: string): Promise<unknown>;
  /** Ids of this side's participants that have not been removed. */
  listSideParticipantIds(gameId: string, side: TeamGameSide): Promise<string[]>;
  saveFormation(input: {
    gameId: string;
    teamId: string;
    side: TeamGameSide;
    userId: string;
    formation: TeamGameFormationInput;
  }): Promise<unknown>;
}
