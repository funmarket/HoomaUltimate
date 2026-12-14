export interface TeamGameLifecycleGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly homeTeamId: string;
  readonly awayTeamId: string;
  readonly scheduledAt: Date | null;
}

export interface TeamGameLifecycleRepository {
  getGame(gameId: string): Promise<TeamGameLifecycleGame | null>;
  /**
   * Cancels an open game that has not started and, in the same transaction, closes its open
   * schedule proposal and pending guest invitations. Returns false when the game is no longer open.
   */
  cancel(gameId: string, actorUserId: string, now: Date): Promise<boolean>;
}
