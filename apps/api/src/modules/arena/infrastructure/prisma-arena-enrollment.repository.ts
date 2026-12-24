import type { AthletesSport } from "@hooma/contracts/athletes";
import type { PrismaClient } from "@hooma/database";
import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import type {
  ArenaEnrollmentRecord,
  ArenaEnrollmentRepository,
} from "../application/arena-enrollment.repository.js";

export class PrismaArenaEnrollmentRepository implements ArenaEnrollmentRepository {
  constructor(private readonly database: PrismaClient) {}

  async findActiveByUserId(userId: string): Promise<ArenaEnrollmentRecord | null> {
    const enrollment = await this.database.arenaEnrollment.findFirst({
      where: { userId, withdrawnAt: null },
      include: { sports: { orderBy: { sport: "asc" } } },
    });
    if (!enrollment) return null;
    return {
      enrolled: true,
      nickname: enrollment.nickname,
      sports: enrollment.sports.map(({ sport }) => sport as AthletesSport),
      updatedAt: enrollment.updatedAt,
    };
  }

  async saveSports(
    userId: string,
    sports: readonly AthletesSport[],
    nickname: string | null,
  ): Promise<ArenaEnrollmentRecord> {
    const enrollment = await this.database.$transaction(async (transaction) => {
      const saved = await transaction.arenaEnrollment.upsert({
        where: { userId },
        create: { userId, nickname, consentedAt: new Date() },
        update: { nickname, consentedAt: new Date(), withdrawnAt: null },
      });
      await transaction.arenaEnrollmentSport.deleteMany({ where: { enrollmentId: saved.id } });
      await transaction.arenaEnrollmentSport.createMany({
        data: sports.map((sport) => ({ enrollmentId: saved.id, sport })),
      });
      return transaction.arenaEnrollment.findUniqueOrThrow({
        where: { id: saved.id },
        include: { sports: { orderBy: { sport: "asc" } } },
      });
    });

    return {
      enrolled: true,
      nickname: enrollment.nickname,
      sports: enrollment.sports.map(({ sport }) => sport as AthletesSport),
      updatedAt: enrollment.updatedAt,
    };
  }

  async withdraw(userId: string): Promise<void> {
    await this.database.$transaction(async (transaction) => {
      const [enrollment] = await transaction.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "ArenaEnrollment" WHERE "userId" = ${userId} FOR UPDATE
      `;
      if (!enrollment) return;
      const now = new Date();
      await transaction.arenaEnrollment.update({
        where: { id: enrollment.id },
        data: { withdrawnAt: now, nickname: null },
      });
      await transaction.arenaEnrollmentSport.deleteMany({ where: { enrollmentId: enrollment.id } });
      const pending = await transaction.arenaChallenge.findMany({
        where: {
          status: "PENDING",
          OR: [{ challengerUserId: userId }, { challengedUserId: userId }],
        },
        select: { id: true, challengerUserId: true, challengedUserId: true, expiresAt: true },
      });
      for (const challenge of pending) {
        const expired = challenge.expiresAt <= now;
        const changed = await transaction.arenaChallenge.updateMany({
          where: { id: challenge.id, status: "PENDING" },
          data: {
            status: expired ? "EXPIRED" : "CANCELLED",
            ...(expired ? {} : { cancelledAt: now }),
            updatedAt: now,
          },
        });
        if (changed.count !== 1) continue;
        const recipientUserId =
          challenge.challengerUserId === userId
            ? challenge.challengedUserId
            : challenge.challengerUserId;
        const recipients = expired
          ? [challenge.challengerUserId, challenge.challengedUserId]
          : [recipientUserId];
        await transaction.outboxEvent.createMany({
          data: recipients.map((recipient) => ({
            topic: ARENA_CHALLENGE_NOTIFICATION_TOPIC,
            aggregateType: "ArenaChallenge",
            aggregateId: challenge.id,
            payload: {
              type: expired ? "ARENA_CHALLENGE_EXPIRED" : "ARENA_CHALLENGE_CANCELLED",
              challengeId: challenge.id,
              recipientUserId: recipient,
              actorUserId: expired ? null : userId,
              occurredAt: now.toISOString(),
            },
          })),
        });
      }
    });
  }
}
