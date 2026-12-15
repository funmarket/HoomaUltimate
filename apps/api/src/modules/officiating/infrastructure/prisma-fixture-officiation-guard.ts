import type { Prisma } from "@hooma/database";
import type { FixtureOfficiationGuard } from "../../tournaments/application/fixture-officiation-guard.js";

/**
 * Officiating's implementation of Tournament's consumer-owned port. It reads OfficiatingMatch rows inside the caller's
 * transaction without taking a lock of its own: the caller already holds the Tournament row lock, and every Officiating
 * command takes that same lock before it writes an OfficiatingMatch row (see PrismaRefereeBoardStore.lockBoard).
 * Lock order: Tournament row, then OfficiatingMatch row.
 */
export class PrismaFixtureOfficiationGuard implements FixtureOfficiationGuard {
  async hasTimedOut(tx: unknown, tournamentMatchId: string): Promise<boolean> {
    const board = await (tx as Prisma.TransactionClient).officiatingMatch.findUnique({
      where: { tournamentMatchId },
      select: { timedOutAt: true },
    });
    return Boolean(board?.timedOutAt);
  }

  async officiatedMatchIds(
    tx: unknown,
    tournamentMatchIds: readonly string[],
  ): Promise<readonly string[]> {
    if (tournamentMatchIds.length === 0) return [];
    const rows = await (tx as Prisma.TransactionClient).officiatingMatch.findMany({
      where: {
        tournamentMatchId: { in: [...tournamentMatchIds] },
        OR: [{ enabled: true }, { kickedOffAt: { not: null } }],
      },
      select: { tournamentMatchId: true },
    });
    // A TeamGame board has no Tournament match and can never officiate a Tournament fixture.
    return rows.flatMap((row) => (row.tournamentMatchId ? [row.tournamentMatchId] : []));
  }
}
