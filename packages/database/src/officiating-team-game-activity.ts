import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Officiating-owned capability: which TeamGames are being officiated right now. A game is actively officiated when
 * its Referee Board has kicked off and the match has not reached full time. Teams' completion Worker consumes this
 * instead of reading Officiating's table, so Officiating keeps the rule and Teams keeps the game's lifecycle.
 *
 * Callers that must act on the answer (completion) take the TeamGame row lock first and then call this inside the
 * same transaction; a kickoff for a TeamGame board takes that same lock before it writes.
 */
export async function activelyOfficiatedTeamGameIds(
  db: PrismaClient | Prisma.TransactionClient,
  gameIds: readonly string[],
): Promise<ReadonlySet<string>> {
  if (gameIds.length === 0) return new Set();
  const rows = await db.officiatingMatch.findMany({
    where: {
      teamGameId: { in: [...gameIds] },
      kickedOffAt: { not: null },
      phase: { not: "FULL_TIME" },
    },
    select: { teamGameId: true },
  });
  return new Set(rows.flatMap((row) => (row.teamGameId ? [row.teamGameId] : [])));
}
