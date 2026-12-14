import type { Prisma } from "@prisma/client";

/**
 * Officiating's report state for a tracked TeamGame. No row means untracked. A tracked game
 * without a confirmed report has a null reference. Teams decides whether its result exists.
 *
 * Call within the transaction holding the owning TeamGame row lock.
 */
export async function trackedTeamGameReport(
  tx: Prisma.TransactionClient,
  gameId: string,
): Promise<{ confirmedReportRef: string | null } | null> {
  const board = await tx.officiatingMatch.findUnique({
    where: {
      teamGameId: gameId,
      OR: [{ enabled: true }, { kickedOffAt: { not: null } }],
    },
    select: { report: { select: { id: true, status: true } } },
  });
  if (!board) return null;
  return {
    confirmedReportRef: board.report?.status === "CONFIRMED" ? board.report.id : null,
  };
}
