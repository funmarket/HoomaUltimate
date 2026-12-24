import type { PrismaClient } from "@hooma/database";
import type {
  TeamGameCheckInGame,
  TeamGameCheckInRepository,
} from "../application/team-game-check-in.repository.js";

export class PrismaTeamGameCheckInRepository implements TeamGameCheckInRepository {
  constructor(private readonly db: PrismaClient) {}

  async getGame(gameId: string): Promise<TeamGameCheckInGame | null> {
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
    const row = await this.db.teamGameParticipant.findFirst({
      where: { gameId, userId, removedAt: null },
      select: { id: true },
    });
    return row !== null;
  }

  async record(input: {
    gameId: string;
    userId: string;
    latitude: number | null;
    longitude: number | null;
  }): Promise<{ checkedInAt: Date }> {
    return this.db.teamGameCheckIn.upsert({
      where: { gameId_userId: { gameId: input.gameId, userId: input.userId } },
      create: input,
      update: {},
      select: { checkedInAt: true },
    });
  }

  async listCheckedInUserIds(gameId: string): Promise<string[]> {
    const rows = await this.db.teamGameCheckIn.findMany({
      where: { gameId },
      orderBy: { checkedInAt: "asc" },
      select: { userId: true },
    });
    return rows.map((row) => row.userId);
  }
}
