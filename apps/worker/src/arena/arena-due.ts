import {
  ARENA_CHALLENGE_NOTIFICATION_TOPIC,
  type ArenaChallengeNotification,
} from "@hooma/contracts/notifications";
import { Prisma, type PrismaClient } from "@hooma/database";

type Ending = {
  readonly type: ArenaChallengeNotification["type"];
  readonly data: Prisma.ArenaChallengeUpdateInput;
};
type DueChallenge = Prisma.ArenaChallengeGetPayload<{ include: { streams: true } }>;

/** Over without a result: it counts for nobody. */
export const noResult: Ending = {
  type: "ARENA_NO_RESULT",
  data: { status: "COMPLETED", resolution: "NO_RESULT" },
};

/**
 * Ends the challenges whose time is up, in bounded batches, and tells both athletes in the same
 * transaction. Each is read again behind its lock, so an athlete who acts first is never undone.
 */
export async function endDueArenaChallenges(
  database: PrismaClient,
  now: Date,
  due: Prisma.ArenaChallengeWhereInput,
  end: (tx: Prisma.TransactionClient, challenge: DueChallenge) => Ending | Promise<Ending>,
): Promise<number> {
  const found = await database.arenaChallenge.findMany({
    where: due,
    orderBy: { id: "asc" },
    take: 100,
    select: { id: true },
  });
  let ended = 0;
  for (const { id } of found) {
    ended += await database.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "ArenaChallenge" WHERE "id" = ${id} FOR UPDATE`,
      );
      const challenge = await tx.arenaChallenge.findFirst({
        where: { AND: [due, { id }] },
        include: { streams: true },
      });
      if (!challenge) return 0;
      const { type, data } = await end(tx, challenge);
      await tx.arenaChallenge.update({
        where: { id },
        data: {
          ...data,
          ...(data.status === "COMPLETED" && { resolvedAt: now }),
          resultDueAt: null,
          updatedAt: now,
        },
      });
      await tx.outboxEvent.createMany({
        data: [challenge.challengerUserId, challenge.challengedUserId].map((recipientUserId) => ({
          topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC,
          aggregateType: "ArenaChallenge",
          aggregateId: id,
          payload: {
            type,
            challengeId: id,
            recipientUserId,
            actorUserId: null,
            occurredAt: now.toISOString(),
          },
        })),
      });
      return 1;
    });
  }
  return ended;
}
