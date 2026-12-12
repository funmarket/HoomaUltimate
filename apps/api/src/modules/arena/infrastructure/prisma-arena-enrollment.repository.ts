import type { AthletesSport } from "@hooma/contracts/athletes";
import type { PrismaClient } from "@hooma/database";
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
      const enrollment = await transaction.arenaEnrollment.findUnique({ where: { userId } });
      if (!enrollment) return;
      await transaction.arenaEnrollment.updateMany({
        where: { id: enrollment.id, withdrawnAt: null },
        data: { withdrawnAt: new Date(), nickname: null },
      });
      await transaction.arenaEnrollmentSport.deleteMany({ where: { enrollmentId: enrollment.id } });
    });
  }
}
