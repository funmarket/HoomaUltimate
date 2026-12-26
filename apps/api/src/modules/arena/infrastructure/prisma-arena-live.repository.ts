import type { PrismaClient } from "@hooma/database";
import type {
  ArenaLiveChallengeRecord,
  ArenaLiveRepository,
  ArenaStreamRecord,
} from "../application/arena-live.repository.js";

export class PrismaArenaLiveRepository implements ArenaLiveRepository {
  constructor(private readonly database: PrismaClient) {}

  async findChallenge(challengeId: string): Promise<ArenaLiveChallengeRecord | null> {
    const row = await this.database.arenaChallenge.findUnique({
      where: { id: challengeId },
      select: {
        id: true,
        ruleSet: true,
        amount: true,
        status: true,
        visibility: true,
        challengerUserId: true,
        challengedUserId: true,
        challenger: { select: { arenaEnrollment: { select: { nickname: true } } } },
        challenged: { select: { arenaEnrollment: { select: { nickname: true } } } },
        streams: { select: { userId: true, provider: true, ref: true, liveAt: true } },
      },
    });
    if (!row) return null;
    const { challenger, challenged, ...fields } = row;
    return {
      ...fields,
      challengerNickname: challenger.arenaEnrollment?.nickname ?? null,
      challengedNickname: challenged.arenaEnrollment?.nickname ?? null,
    };
  }

  async readBirthDate(userId: string): Promise<Date | null> {
    const passport = await this.database.arenaAthletePassport.findUnique({
      where: { userId },
      select: { birthDate: true },
    });
    return passport?.birthDate ?? null;
  }

  async saveStream(challengeId: string, { userId, ...stream }: ArenaStreamRecord): Promise<void> {
    await this.database.arenaChallengeStream.upsert({
      where: { challengeId_userId: { challengeId, userId } },
      create: { challengeId, userId, ...stream },
      update: stream,
    });
  }

  async deleteStream(challengeId: string, userId: string): Promise<void> {
    await this.database.arenaChallengeStream.deleteMany({ where: { challengeId, userId } });
  }
}
