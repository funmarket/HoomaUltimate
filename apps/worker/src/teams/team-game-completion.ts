import type { PrismaClient } from "@hooma/database";
import { trackedTeamGameReport } from "@hooma/database";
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
  // Tracked games whose window has closed but whose official outcome is incomplete.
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
      // Lock the owning row and revalidate the scanned schedule before reading the report.
      const result = await database.$transaction(async (tx) => {
        const [locked] = await tx.$queryRaw<{ scheduledAt: Date | null; endsAt: Date | null }[]>`
          SELECT "scheduledAt", "endsAt" FROM "TeamGame"
          WHERE "id" = ${game.id} AND "status" = 'CONFIRMED'
          FOR UPDATE`;
        if (
          !locked ||
          locked.scheduledAt?.getTime() !== game.scheduledAt?.getTime() ||
          locked.endsAt?.getTime() !== game.endsAt?.getTime()
        ) {
          return "SKIPPED";
        }
        const report = await trackedTeamGameReport(tx, game.id);
        if (report && !report.confirmedReportRef) return "DEFERRED";

        // Teams owns the result and the lifecycle write. A different report's result
        // cannot satisfy this gate.
        const updated = await tx.teamGame.updateMany({
          where: {
            id: game.id,
            status: "CONFIRMED",
            scheduledAt: game.scheduledAt,
            endsAt: game.endsAt,
            ...(report?.confirmedReportRef && {
              officialResults: { some: { reportRef: report.confirmedReportRef } },
            }),
          },
          data: { status: "COMPLETED" },
        });
        return updated.count === 1 ? "COMPLETED" : "DEFERRED";
      });
      if (result === "COMPLETED") completed += 1;
      if (result === "DEFERRED") deferred += 1;
    }
    if (page.length < PAGE_SIZE) break;
  }
  return { completed, deferred };
}
