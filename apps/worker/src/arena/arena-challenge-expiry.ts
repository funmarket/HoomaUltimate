import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";

/** Expires pending challenges in bounded batches and queues private notices atomically. */
export async function expireDueArenaChallenges(database: PrismaClient, now = new Date()) {
  const due = await database.arenaChallenge.findMany({
    where: { status: "PENDING", expiresAt: { lte: now } },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    take: 100,
    select: { id: true, challengerUserId: true, challengedUserId: true },
  });
  let expiredChallenges = 0;
  for (const challenge of due) {
    const expired = await database.$transaction(async (tx) => {
      const updated = await tx.arenaChallenge.updateMany({
        where: { id: challenge.id, status: "PENDING", expiresAt: { lte: now } },
        data: { status: "EXPIRED", updatedAt: now },
      });
      if (updated.count !== 1) return false;
      await tx.outboxEvent.createMany({
        data: [challenge.challengerUserId, challenge.challengedUserId].map((recipientUserId) => ({
          topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC,
          aggregateType: "ArenaChallenge",
          aggregateId: challenge.id,
          payload: {
            type: "ARENA_CHALLENGE_EXPIRED",
            challengeId: challenge.id,
            recipientUserId,
            actorUserId: null,
            occurredAt: now.toISOString(),
          },
        })),
      });
      return true;
    });
    if (expired) expiredChallenges++;
  }
  return { expiredChallenges };
}

/** A lone result report counts once the other athlete's time is over. */
export async function settleOverdueArenaResults(database: PrismaClient, now = new Date()) {
  const overdue = { status: "RESULT_PENDING", resultDueAt: { lte: now } } as const;
  const due = await database.arenaChallenge.findMany({
    where: overdue,
    orderBy: [{ resultDueAt: "asc" }, { id: "asc" }],
    take: 100,
    select: { id: true, challengerUserId: true, challengedUserId: true },
  });
  let settledResults = 0;
  for (const challenge of due) {
    const settled = await database.$transaction(async (tx) => {
      const updated = await tx.arenaChallenge.updateMany({
        where: { id: challenge.id, ...overdue },
        data: {
          status: "COMPLETED",
          resolution: "SINGLE_REPORT_TIMEOUT",
          resolvedAt: now,
          resultDueAt: null,
          updatedAt: now,
        },
      });
      if (updated.count !== 1) return false;
      await tx.arenaChallengeResultProposal.updateMany({
        where: { challengeId: challenge.id, status: "PENDING_CONFIRMATION" },
        data: { status: "CONFIRMED", respondedAt: now },
      });
      await tx.outboxEvent.createMany({
        data: [challenge.challengerUserId, challenge.challengedUserId].map((recipientUserId) => ({
          topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC,
          aggregateType: "ArenaChallenge",
          aggregateId: challenge.id,
          payload: {
            type: "ARENA_RESULT_CONFIRMED",
            challengeId: challenge.id,
            recipientUserId,
            actorUserId: null,
            occurredAt: now.toISOString(),
          },
        })),
      });
      return true;
    });
    if (settled) settledResults++;
  }
  return { settledResults };
}
