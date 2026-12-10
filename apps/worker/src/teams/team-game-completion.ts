import type { PrismaClient } from "@hooma/database";
import { MATCHDAY_CHAT_CLOSE_AFTER_MS, matchdayChatWindow } from "@hooma/domain/matchday";

const PAGE_SIZE = 500;

/**
 * Completes confirmed Team games whose canonical matchday has closed (the shared matchday window
 * that ends after the game's end, or after kickoff when no end was agreed). The status guard keeps
 * a game that was cancelled or already completed untouched, so reruns and overlaps are harmless.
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
    const due = page
      .filter(
        (game) =>
          game.scheduledAt && matchdayChatWindow(game.scheduledAt, game.endsAt).closesAt <= now,
      )
      .map((game) => game.id);
    if (due.length) {
      const result = await database.teamGame.updateMany({
        where: { id: { in: due }, status: "CONFIRMED" },
        data: { status: "COMPLETED" },
      });
      completed += result.count;
    }
    if (page.length < PAGE_SIZE) break;
  }
  return { completed };
}
