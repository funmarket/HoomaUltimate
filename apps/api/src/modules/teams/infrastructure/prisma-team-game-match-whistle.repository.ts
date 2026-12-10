import type { PrismaClient } from "@hooma/database";
import type {
  MatchWhistleGame,
  TeamGameMatchWhistleRepository,
} from "../application/team-game-match-whistle.repository.js";

export class PrismaTeamGameMatchWhistleRepository implements TeamGameMatchWhistleRepository {
  constructor(private readonly db: PrismaClient) {}

  getGame(gameId: string): Promise<MatchWhistleGame | null> {
    return this.db.teamGame.findUnique({
      where: { id: gameId },
      select: {
        id: true,
        status: true,
        scheduledAt: true,
        endsAt: true,
        homeTeamId: true,
        awayTeamId: true,
      },
    });
  }

  async isActiveParticipant(gameId: string, userId: string): Promise<boolean> {
    return (
      (await this.db.teamGameParticipant.findFirst({
        where: { gameId, userId, removedAt: null },
        select: { id: true },
      })) !== null
    );
  }
}
