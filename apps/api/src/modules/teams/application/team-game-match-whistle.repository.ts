export interface MatchWhistleGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly scheduledAt: Date | null;
  readonly endsAt: Date | null;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export interface TeamGameMatchWhistleRepository {
  getGame(gameId: string): Promise<MatchWhistleGame | null>;
  /**
   * Runs `run` with the game's confirmed closing time while holding a shared row lock, so a schedule
   * change or cancellation (which take the exclusive lock) cannot commit mid-operation. Skips the
   * run when the game is not CONFIRMED with a kickoff.
   */
  withConfirmedClosingTime(gameId: string, run: (closesAt: Date) => Promise<void>): Promise<void>;
  /** Squad members, accepted guests included, who have not been removed. */
  isActiveParticipant(gameId: string, userId: string): Promise<boolean>;
}
