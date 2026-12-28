import type { AthletesSport } from "@hooma/contracts/athletes";
import type { Prisma, PrismaClient } from "@hooma/database";
import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import type {
  ArenaEnrollmentRecord,
  ArenaEnrollmentRepository,
} from "../application/arena-enrollment.repository.js";

export const enrollmentWithPhoto = {
  sports: { orderBy: { sport: "asc" } },
  user: { select: { arenaAthletePassport: { select: { photoMediaId: true } } } },
} satisfies Prisma.ArenaEnrollmentInclude;

export function mapEnrollment(enrollment: {
  nickname: string | null;
  sports: Array<{ sport: string }>;
  shownAt: Date | null;
  updatedAt: Date;
  user: { arenaAthletePassport: { photoMediaId: string | null } | null };
}): ArenaEnrollmentRecord {
  return {
    enrolled: true,
    nickname: enrollment.nickname,
    sports: enrollment.sports.map(({ sport }) => sport as AthletesSport),
    shown: enrollment.shownAt !== null,
    photoMediaId: enrollment.user.arenaAthletePassport?.photoMediaId ?? null,
    updatedAt: enrollment.updatedAt,
  };
}

export class PrismaArenaEnrollmentRepository implements ArenaEnrollmentRepository {
  constructor(private readonly database: PrismaClient) {}

  async findActiveByUserId(userId: string): Promise<ArenaEnrollmentRecord | null> {
    const enrollment = await this.database.arenaEnrollment.findFirst({
      where: { userId, withdrawnAt: null },
      include: enrollmentWithPhoto,
    });
    return enrollment && mapEnrollment(enrollment);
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
        include: enrollmentWithPhoto,
      });
    });

    return mapEnrollment(enrollment);
  }

  async setShown(userId: string, shown: boolean): Promise<ArenaEnrollmentRecord | null> {
    // Conditional, so a choice that meets a withdrawal cannot show someone who left.
    await this.database.arenaEnrollment.updateMany({
      where: { userId, withdrawnAt: null, shownAt: shown ? null : { not: null } },
      data: { shownAt: shown ? new Date() : null },
    });
    return this.findActiveByUserId(userId);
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
        data: { withdrawnAt: now, nickname: null, shownAt: null },
      });
      await transaction.arenaEnrollmentSport.deleteMany({ where: { enrollmentId: enrollment.id } });
      // Nothing they put out for others outlives their stay, and they want nobody's post any more.
      await transaction.arenaOpenChallenge.updateMany({
        where: { userId, closedAt: null },
        data: { closedAt: now },
      });
      await transaction.arenaOpenChallengeTaker.deleteMany({ where: { userId } });
      await transaction.arenaSoloLive.updateMany({
        where: { userId, finishedAt: null },
        data: { finishedAt: now },
      });
      await transaction.arenaSoloLiveCircle.deleteMany({ where: { userId } });
      // In one order, so two rivals leaving together cannot block each other.
      await transaction.$executeRaw`
        UPDATE "ArenaChallenge" SET "visibility" = 'PRIVATE' WHERE "id" IN (
          SELECT "id" FROM "ArenaChallenge"
          WHERE "visibility" = 'PUBLIC'
            AND (${userId} IN ("challengerUserId", "challengedUserId"))
          ORDER BY "id" FOR UPDATE
        )
      `;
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
