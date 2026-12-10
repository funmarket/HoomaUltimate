export interface MatchWhistleGame {
  readonly id: string;
  readonly status: "SCHEDULING" | "CONFIRMED" | "COMPLETED" | "CANCELLED";
  readonly scheduledAt: Date | null;
  readonly endsAt: Date | null;
  readonly homeTeamId: string;
  readonly awayTeamId: string;
}

export interface MatchWhistleMessage {
  readonly id: string;
  readonly userId: string;
  readonly body: string;
  readonly createdAt: Date;
  readonly author: { readonly displayName: string | null; readonly username: string | null };
}

export interface TeamGameMatchWhistleRepository {
  getGame(gameId: string): Promise<MatchWhistleGame | null>;
  /** Squad members, accepted guests included, who have not been removed. */
  isActiveParticipant(gameId: string, userId: string): Promise<boolean>;
  listMessages(gameId: string): Promise<MatchWhistleMessage[]>;
  /** Creates the room on first use and keeps its window equal to the game's current schedule. */
  post(input: {
    gameId: string;
    userId: string;
    body: string;
    window: { opensAt: Date; closesAt: Date };
  }): Promise<MatchWhistleMessage>;
}
