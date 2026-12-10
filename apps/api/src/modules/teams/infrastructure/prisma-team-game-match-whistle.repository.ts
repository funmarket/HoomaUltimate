import type { PrismaClient } from "@hooma/database";
import type {
  MatchWhistleGame,
  MatchWhistleMessage,
  TeamGameMatchWhistleRepository,
} from "../application/team-game-match-whistle.repository.js";

const PAGE = 100;
const messageSelect = {
  id: true,
  userId: true,
  body: true,
  createdAt: true,
  user: { select: { presentation: { select: { displayName: true, username: true } } } },
} as const;

type Row = {
  id: string;
  userId: string;
  body: string;
  createdAt: Date;
  user: { presentation: { displayName: string | null; username: string | null } | null };
};

const toMessage = (row: Row): MatchWhistleMessage => ({
  id: row.id,
  userId: row.userId,
  body: row.body,
  createdAt: row.createdAt,
  author: {
    displayName: row.user.presentation?.displayName ?? null,
    username: row.user.presentation?.username ?? null,
  },
});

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

  async listMessages(gameId: string): Promise<MatchWhistleMessage[]> {
    const rows = await this.db.teamGameChatMessage.findMany({
      where: { room: { gameId } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE,
      select: messageSelect,
    });
    return rows.reverse().map(toMessage);
  }

  post(input: {
    gameId: string;
    userId: string;
    body: string;
    window: { opensAt: Date; closesAt: Date };
  }): Promise<MatchWhistleMessage> {
    const { gameId, userId, body, window } = input;
    return this.db.$transaction(async (tx) => {
      const room = await tx.teamGameChatRoom.upsert({
        where: { gameId },
        create: { gameId, ...window },
        // A rescheduled game moves the room and the expiry of what was already said.
        update: window,
        select: { id: true, closesAt: true },
      });
      await tx.teamGameChatMessage.updateMany({
        where: { roomId: room.id, expiresAt: { not: window.closesAt } },
        data: { expiresAt: window.closesAt },
      });
      const row = await tx.teamGameChatMessage.create({
        data: { roomId: room.id, userId, body, expiresAt: window.closesAt },
        select: messageSelect,
      });
      return toMessage(row);
    });
  }
}
