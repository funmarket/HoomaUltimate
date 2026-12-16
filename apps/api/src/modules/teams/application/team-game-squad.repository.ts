import type { TeamGameSide } from "@hooma/contracts/team-games";

export interface TeamGameSquadGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export type SquadAddResult = "ADDED" | "ALREADY_IN_SQUAD" | "ON_OTHER_SIDE" | "NOT_ACTIVE_PLAYER";
export type SquadRemoveResult = "REMOVED" | "NOT_IN_SQUAD" | "IS_STARTER";

export interface TeamGameSquadRepository {
  getGame(gameId: string): Promise<TeamGameSquadGame | null>;
  /** Adds an active Team player to the side; a previously removed player is restored. */
  addPlayer(input: {
    gameId: string;
    teamId: string;
    side: TeamGameSide;
    userId: string;
    selectedByUserId: string;
  }): Promise<SquadAddResult>;
  /** Soft-removes a player; refuses starters of the current formation and clears bench entries. */
  removePlayer(input: {
    gameId: string;
    side: TeamGameSide;
    userId: string;
    removedByUserId: string;
  }): Promise<SquadRemoveResult>;
}
