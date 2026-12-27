import { Prisma, type PrismaClient } from "@hooma/database";
import type { ArenaVoteRepository } from "../application/arena-vote.repository.js";

/** Votes, the count and the clock all wait their turn on the challenge row. */
export const lockArenaChallenge = (tx: Prisma.TransactionClient, id: string) =>
  tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ArenaChallenge" WHERE "id" = ${id} FOR UPDATE`);

export class PrismaArenaVoteRepository implements ArenaVoteRepository {
  constructor(private readonly database: PrismaClient) {}

  findVoting(challengeId: string) {
    return this.database.arenaChallenge.findUnique({
      where: { id: challengeId },
      select: {
        status: true,
        visibility: true,
        challengerUserId: true,
        challengedUserId: true,
        respondedAt: true,
        voteClosesAt: true,
      },
    });
  }

  async readAccountCreatedAt(userId: string) {
    const user = await this.database.user.findUnique({
      where: { id: userId },
      select: { createdAt: true },
    });
    return user?.createdAt ?? null;
  }

  async findVote(challengeId: string, voterUserId: string) {
    const vote = await this.database.arenaChallengeVote.findUnique({
      where: { challengeId_voterUserId: { challengeId, voterUserId } },
      select: { choiceUserId: true },
    });
    return vote?.choiceUserId ?? null;
  }

  async saveVote(challengeId: string, voterUserId: string, choiceUserId: string, now: Date) {
    return this.database.$transaction(async (tx) => {
      await lockArenaChallenge(tx, challengeId);
      const open = await tx.arenaChallenge.count({
        where: { id: challengeId, status: "ACCEPTED", voteClosesAt: { gt: now } },
      });
      if (!open) return false;
      await tx.arenaChallengeVote.upsert({
        where: { challengeId_voterUserId: { challengeId, voterUserId } },
        create: { challengeId, voterUserId, choiceUserId },
        update: { choiceUserId },
      });
      return true;
    });
  }
}
