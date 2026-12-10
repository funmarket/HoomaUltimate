import type { PrismaClient } from "@hooma/database";

export type TeamGameChatCleanupDatabase = Pick<
  PrismaClient,
  "teamGameChatMessage" | "teamGameChatRoom"
>;

export interface TeamGameChatCleanupResult {
  readonly deletedMessages: number;
  readonly deletedRooms: number;
}

/** Physical cleanup of expired Match Whistle messages and closed rooms. */
export async function cleanupExpiredTeamGameChat(
  database: TeamGameChatCleanupDatabase,
  now: Date = new Date(),
): Promise<TeamGameChatCleanupResult> {
  const messages = await database.teamGameChatMessage.deleteMany({
    where: { expiresAt: { lte: now } },
  });
  const rooms = await database.teamGameChatRoom.deleteMany({ where: { closesAt: { lte: now } } });
  return { deletedMessages: messages.count, deletedRooms: rooms.count };
}
