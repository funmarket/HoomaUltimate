import { crowdWinner } from "@hooma/contracts/arena-vote";
import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import { Prisma, type PrismaClient } from "@hooma/database";

/** Counts live votes that have closed. Too few or level leaves the challenge without a winner. */
export async function settleClosedArenaVotes(database: PrismaClient, now = new Date()) {
  const closed = {
    status: "ACCEPTED",
    voteSettledAt: null,
    voteClosesAt: { lte: now },
  } as const;
  const due = await database.arenaChallenge.findMany({
    where: closed,
    orderBy: [{ voteClosesAt: "asc" }, { id: "asc" }],
    take: 100,
    select: { id: true, challengerUserId: true, challengedUserId: true },
  });
  let settledVotes = 0;
  for (const { id, challengerUserId, challengedUserId } of due) {
    const settled = await database.$transaction(async (tx) => {
      // A vote being written right now is counted or refused, never lost in between.
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "ArenaChallenge" WHERE "id" = ${id} FOR UPDATE`,
      );
      if (!(await tx.arenaChallenge.count({ where: { id, ...closed } }))) return false;
      const votesFor = (choiceUserId: string) =>
        tx.arenaChallengeVote.count({ where: { challengeId: id, choiceUserId } });
      const side = crowdWinner(await votesFor(challengerUserId), await votesFor(challengedUserId));
      await tx.arenaChallenge.update({
        where: { id },
        data: {
          voteSettledAt: now,
          updatedAt: now,
          ...(side && {
            status: "COMPLETED",
            resolution: "CROWD_VOTE",
            resolvedAt: now,
            crowdWinnerUserId: side === "CHALLENGER" ? challengerUserId : challengedUserId,
          }),
        },
      });
      if (!side) return true;
      await tx.outboxEvent.createMany({
        data: [challengerUserId, challengedUserId].map((recipientUserId) => ({
          topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC,
          aggregateType: "ArenaChallenge",
          aggregateId: id,
          payload: {
            type: "ARENA_RESULT_CONFIRMED",
            challengeId: id,
            recipientUserId,
            actorUserId: null,
            occurredAt: now.toISOString(),
          },
        })),
      });
      return true;
    });
    if (settled) settledVotes++;
  }
  return { settledVotes };
}
