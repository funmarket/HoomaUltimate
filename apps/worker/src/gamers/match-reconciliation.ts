import { lockGamerMatchForUpdate, type PrismaClient } from "@hooma/database";
import { decideGamerMatchOutcome } from "@hooma/domain/gamers";

const BATCH_SIZE = 50;

export type GamerMatchReconciliationResult = {
  scanned: number;
  verified: number;
  disputed: number;
  failed: number;
};

type MatchOutcome = "VERIFIED" | "DISPUTED" | "WAITING" | "SKIPPED";

/**
 * Resolves pending matches by the EA FC policy. The candidate list is only a hint: each match is
 * decided inside its own transaction, after the match row lock, from submissions read under that lock.
 */
export async function reconcileGamerMatches(
  database: PrismaClient,
  now = new Date(),
): Promise<GamerMatchReconciliationResult> {
  const candidates = await database.gamerMatchSession.findMany({
    where: { status: "PENDING_VERIFICATION" },
    orderBy: [{ submissionDeadline: "asc" }, { updatedAt: "asc" }],
    take: BATCH_SIZE,
    select: { id: true },
  });
  const result: GamerMatchReconciliationResult = {
    scanned: candidates.length,
    verified: 0,
    disputed: 0,
    failed: 0,
  };

  for (const candidate of candidates) {
    try {
      const outcome = await reconcileMatch(database, candidate.id, now);
      if (outcome === "VERIFIED") result.verified += 1;
      if (outcome === "DISPUTED") result.disputed += 1;
    } catch (error) {
      result.failed += 1;
      console.error("Gamer match reconciliation failed for one match", {
        matchId: candidate.id,
        error,
      });
    }
  }

  return result;
}

async function reconcileMatch(
  database: PrismaClient,
  matchId: string,
  now: Date,
): Promise<MatchOutcome> {
  return database.$transaction(async (tx) => {
    if (!(await lockGamerMatchForUpdate(tx, matchId))) return "SKIPPED";
    const match = await tx.gamerMatchSession.findUnique({
      where: { id: matchId },
      select: {
        status: true,
        submissionDeadline: true,
        submissions: {
          select: { side: true, challengerScore: true, challengedScore: true },
          orderBy: { submittedAt: "asc" },
        },
      },
    });
    if (!match || match.status !== "PENDING_VERIFICATION") return "SKIPPED";

    const decision = decideGamerMatchOutcome({
      submissions: match.submissions,
      submissionDeadline: match.submissionDeadline,
      now,
    });
    if (decision.kind === "WAIT") return "WAITING";

    if (decision.kind === "DISPUTE") {
      const disputed = await tx.gamerMatchSession.updateMany({
        where: { id: matchId, status: "PENDING_VERIFICATION" },
        data: { status: "DISPUTED" },
      });
      return disputed.count === 1 ? "DISPUTED" : "SKIPPED";
    }

    const verified = await tx.gamerMatchSession.updateMany({
      where: { id: matchId, status: "PENDING_VERIFICATION" },
      data: {
        status: "VERIFIED",
        finalChallengerScore: decision.challengerScore,
        finalChallengedScore: decision.challengedScore,
        winnerSide: decision.winnerSide,
        resolution: decision.resolution,
        resolvedAt: now,
      },
    });
    return verified.count === 1 ? "VERIFIED" : "SKIPPED";
  });
}
