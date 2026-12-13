import { Prisma } from "@prisma/client";

/**
 * The single concurrency protocol for a Gamer match. Every transaction that reads a match to decide
 * or change its state takes this row lock first, then rereads the match and its submissions while
 * holding it. Returns false when the match does not exist.
 */
export async function lockGamerMatchForUpdate(
  tx: Prisma.TransactionClient,
  matchId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT "id"
    FROM "GamerMatchSession"
    WHERE "id" = ${matchId}
    FOR UPDATE
  `);
  return rows.length === 1;
}
