export interface TeamGameCheckInGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED" | "ABANDONED";
  readonly scheduledAt: Date | null;
  readonly endsAt: Date | null;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export interface TeamGameCheckInRepository {
  getGame(gameId: string): Promise<TeamGameCheckInGame | null>;
  isActiveParticipant(gameId: string, userId: string): Promise<boolean>;
  /** Idempotent: a repeated check-in keeps the first record. */
  record(input: {
    gameId: string;
    userId: string;
    latitude: number | null;
    longitude: number | null;
  }): Promise<{ checkedInAt: Date }>;
  listCheckedInUserIds(gameId: string): Promise<string[]>;
}
