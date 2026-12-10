export interface MatchWhistleGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  readonly scheduledAt: Date | null;
  readonly endsAt: Date | null;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export interface TeamGameMatchWhistleRepository {
  getGame(gameId: string): Promise<MatchWhistleGame | null>;
  /** Squad members, accepted guests included, who have not been removed. */
  isActiveParticipant(gameId: string, userId: string): Promise<boolean>;
}
