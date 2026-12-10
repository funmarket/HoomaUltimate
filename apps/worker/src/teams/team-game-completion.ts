import type { PrismaClient } from "@hooma/database";
import { MATCHDAY_CHAT_CLOSE_AFTER_MS, matchdayChatWindow } from "@hooma/domain/matchday";

const PAGE_SIZE = 500;

/**
 * Completes confirmed Team games whose canonical matchday has closed (the shared matchday window
 * that ends after the game's end, or after kickoff when no end was agreed). The write is guarded by status and by the
 * schedule it read, so a cancelled, completed or rescheduled game is untouched and reruns are harmless.
 */
export async function completeFinishedTeamGames(
  database: PrismaClient,
  now = new Date(),
): Promise<{ readonly completed: number }> {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Team game completion requires a valid instant");
  }
  // No game can have closed before its kickoff plus the shared close delay.
  const latestKickoff = new Date(now.getTime() - MATCHDAY_CHAT_CLOSE_AFTER_MS);
  let completed = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await database.teamGame.findMany({
      where: { status: "CONFIRMED", scheduledAt: { not: null, lte: latestKickoff } },
      select: { id: true, scheduledAt: true, endsAt: true },
      orderBy: { id: "asc" },
      take: PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (!page.length) break;
    cursor = page[page.length - 1]!.id;
    for (const game of page) {
      if (!game.scheduledAt) continue;
      if (matchdayChatWindow(game.scheduledAt, game.endsAt).closesAt > now) continue;
      // The write repeats the schedule it was decided from, so a reschedule accepted after the
      // read (which rewrites scheduledAt/endsAt) matches nothing and the game stays open.
      const result = await database.teamGame.updateMany({
        where: {
          id: game.id,
          status: "CONFIRMED",
          scheduledAt: game.scheduledAt,
          endsAt: game.endsAt,
        },
        data: { status: "COMPLETED" },
      });
      completed += result.count;
    }
    if (page.length < PAGE_SIZE) break;
  }
  return { completed };
}
