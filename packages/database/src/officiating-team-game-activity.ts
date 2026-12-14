import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Officiating-owned capability: TeamGames tracked by a Referee Board whose official outcome is not yet complete. A
 * tracked game is one whose board is enabled or has kicked off. Its outcome is complete only when BOTH hold: the
 * official report is CONFIRMED, and Teams has stored the official result for that game. FULL_TIME is not confirmation,
 * and a confirmed report with no stored result is a partial state that must not complete the game.
 *
 * Teams' completion Worker consumes this and does not read Officiating's table itself. Callers that act on the answer
 * take the TeamGame row lock first and call this inside the same transaction.
 */
export async function officiatedTeamGameIdsAwaitingConfirmation(
  db: PrismaClient | Prisma.TransactionClient,
  gameIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (gameIds.length === 0) return new Set();
  const rows = await db.officiatingMatch.findMany({
    where: {
      teamGameId: { in: [...gameIds] },
      OR: [{ enabled: true }, { kickedOffAt: { not: null } }],
    },
    select: {
      teamGameId: true,
      report: { select: { status: true } },
      teamGame: { select: { officialResults: { select: { id: true }, take: 1 } } },
    },
  });
  const awaiting = rows.flatMap((row) => {
    if (!row.teamGameId) return [];
    const confirmed = row.report?.status === "CONFIRMED";
    const stored = (row.teamGame?.officialResults.length ?? 0) > 0;
    return confirmed && stored ? [] : [row.teamGameId];
  });
  return new Set(awaiting);
}
