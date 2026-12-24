import type { PrismaClient } from "@hooma/database";
import { matchdayChatWindow } from "@hooma/domain/matchday";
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

  withConfirmedClosingTime(gameId: string, run: (closesAt: Date) => Promise<void>): Promise<void> {
    return this.db.$transaction(
      async (tx) => {
        const rows = await tx.$queryRaw<
          { status: string; scheduledAt: Date | null; endsAt: Date | null }[]
        >`SELECT "status", "scheduledAt", "endsAt" FROM "TeamGame" WHERE "id" = ${gameId} FOR SHARE`;
        const game = rows[0];
        if (!game || game.status !== "CONFIRMED" || !game.scheduledAt) return;
        await run(matchdayChatWindow(game.scheduledAt, game.endsAt).closesAt);
      },
      { timeout: 30_000 },
    );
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
