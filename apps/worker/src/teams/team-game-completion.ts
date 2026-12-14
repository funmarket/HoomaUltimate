import type { PrismaClient } from "@hooma/database";
import { officiatedTeamGameIdsAwaitingConfirmation } from "@hooma/database";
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
): Promise<{ readonly completed: number; readonly deferred: number }> {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Team game completion requires a valid instant");
  }
  // No game can have closed before its kickoff plus the shared close delay.
  const latestKickoff = new Date(now.getTime() - MATCHDAY_CHAT_CLOSE_AFTER_MS);
  let completed = 0;
  // Games whose window has closed but that an active Referee Board is still officiating: left CONFIRMED for now.
  let deferred = 0;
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
      // Locks the game row first (the same lock a TeamGame board command takes), then checks in this transaction
      // whether a tracked Referee Board still awaits its confirmed official result. FULL_TIME is not confirmation, so
      // such a game stays CONFIRMED until the report is confirmed; no timeout or automatic result is applied.
      const result = await database.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "TeamGame" WHERE "id" = ${game.id} FOR UPDATE`;
        if ((await officiatedTeamGameIdsAwaitingConfirmation(tx, [game.id])).has(game.id)) {
          deferred += 1;
          return { count: 0 };
        }
        // The write repeats the schedule it was decided from, so a reschedule accepted after the
        // read (which rewrites scheduledAt/endsAt) matches nothing and the game stays open.
        return tx.teamGame.updateMany({
          where: {
            id: game.id,
            status: "CONFIRMED",
            scheduledAt: game.scheduledAt,
            endsAt: game.endsAt,
          },
          data: { status: "COMPLETED" },
        });
      });
      completed += result.count;
    }
    if (page.length < PAGE_SIZE) break;
  }
  return { completed, deferred };
}
