import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import { Prisma, type PrismaClient } from "@hooma/database";
import { challengeInclude, mapChallenge } from "./arena-challenge-record.js";

export async function notify(
  tx: Prisma.TransactionClient,
  input: {
    type: string;
    challengeId: string;
    recipientUserId: string;
    actorUserId: string | null;
    occurredAt: Date;
  },
) {
  if (input.actorUserId !== null && input.recipientUserId === input.actorUserId) return;
  await tx.outboxEvent.create({
    data: {
      topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC,
      aggregateType: "ArenaChallenge",
      aggregateId: input.challengeId,
      payload: {
        ...input,
        occurredAt: input.occurredAt.toISOString(),
      },
    },
  });
}

/** The same for both athletes, whoever challenged. */
export const pairKey = (pair: { challengerUserId: string; challengedUserId: string }) =>
  [pair.challengerUserId, pair.challengedUserId].sort().join(":");

/** Everything that changes an agreed challenge waits its turn on the challenge row. */
export const lockArenaChallenge = (tx: Prisma.TransactionClient, id: string) =>
  tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ArenaChallenge" WHERE "id" = ${id} FOR UPDATE`);

/**
 * Which of these athletes are in Arena, whatever they do there. Their enrollment rows are locked
 * in stable user-id order, so withdrawal and challenge actions serialize.
 */
export async function lockArenaMembers(
  tx: Prisma.TransactionClient,
  userIds: readonly string[],
): Promise<readonly string[]> {
  const uniqueIds = [...new Set(userIds)].sort();
  const rows = await tx.$queryRaw<Array<{ userId: string }>>(Prisma.sql`
    SELECT "userId"
    FROM "ArenaEnrollment"
    WHERE "userId" IN (${Prisma.join(uniqueIds)}) AND "withdrawnAt" IS NULL
    ORDER BY "userId"
    FOR UPDATE
  `);
  return rows.map(({ userId }) => userId);
}

const agreed = { resultProposals: { orderBy: { revision: "desc" } } } as const;
type AgreedChallenge = Prisma.ArenaChallengeGetPayload<{ include: typeof agreed }>;

/**
 * One athlete's change to a challenge both agreed on, while both are still in Arena. Athletes are
 * locked before the challenge, the order every other Arena write uses. Null when `change` refuses.
 */
export async function changeAgreedChallenge(
  database: PrismaClient,
  { challengeId, actorUserId }: { challengeId: string; actorUserId: string },
  change: (
    tx: Prisma.TransactionClient,
    challenge: AgreedChallenge,
    opponentUserId: string,
  ) => Promise<boolean>,
) {
  return database.$transaction(async (tx) => {
    const pair = await tx.arenaChallenge.findUnique({
      where: { id: challengeId },
      select: { challengerUserId: true, challengedUserId: true },
    });
    if (!pair) return null;
    const athletes = [pair.challengerUserId, pair.challengedUserId];
    const opponentUserId = athletes.find((id) => id !== actorUserId);
    if (!athletes.includes(actorUserId) || !opponentUserId) return null;
    if ((await lockArenaMembers(tx, athletes)).length !== 2) return null;
    await lockArenaChallenge(tx, challengeId);
    const challenge = await tx.arenaChallenge.findUniqueOrThrow({
      where: { id: challengeId },
      include: agreed,
    });
    if (!(await change(tx, challenge, opponentUserId))) return null;
    return mapChallenge(
      await tx.arenaChallenge.findUniqueOrThrow({
        where: { id: challengeId },
        include: challengeInclude,
      }),
    );
  });
}
