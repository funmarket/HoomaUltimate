import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Officiating-owned capability: TeamGames that are tracked by a Referee Board whose official result is not yet
 * confirmed. A tracked game is one whose board is enabled or has kicked off. Its lifecycle waits for the official
 * report to reach CONFIRMED, because FULL_TIME is not an official result: the report may still be submitted, returned,
 * resubmitted, confirmed or left unfinished. Teams' completion Worker consumes this instead of reading Officiating's
 * table, so Officiating keeps the rule and Teams keeps the game's lifecycle.
 *
 * Callers that act on the answer take the TeamGame row lock first and call this inside the same transaction; a
 * TeamGame board command takes that same lock before it writes.
 */
export async function officiatedTeamGameIdsAwaitingConfirmation(
  db: PrismaClient | Prisma.TransactionClient,
  gameIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (gameIds.length === 0) return new Set();
  const rows = await db.officiatingMatch.findMany({
    where: {
      teamGameId: { in: [...gameIds] },
      AND: [
        { OR: [{ enabled: true }, { kickedOffAt: { not: null } }] },
        { OR: [{ report: { is: null } }, { report: { is: { status: { not: "CONFIRMED" } } } }] },
      ],
    },
    select: { teamGameId: true },
  });
  return new Set(rows.flatMap((row) => (row.teamGameId ? [row.teamGameId] : [])));
}
