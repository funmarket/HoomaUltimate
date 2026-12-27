import { ARENA_LIVE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type {
  ArenaLiveChallengeRecord,
  ArenaLiveRepository,
  ArenaStreamRecord,
} from "../application/arena-live.repository.js";
import { voteClosesAt } from "../domain/arena-vote-window.js";
import { lockArenaChallenge } from "./prisma-arena-vote.repository.js";

const LIVE_NOW_LIMIT = 20;
const athletes = {
  challenger: { select: { arenaEnrollment: { select: { nickname: true } } } },
  challenged: { select: { arenaEnrollment: { select: { nickname: true } } } },
} as const;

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
        voteClosesAt: true,
        voteSettledAt: true,
        crowdWinnerUserId: true,
        ...athletes,
        streams: {
          select: { userId: true, provider: true, ref: true, liveAt: true, finishedAt: true },
        },
      },
    });
    if (!row) return null;
    const { challenger, challenged, ...fields } = row;
    const counted = await this.database.arenaChallengeVote.groupBy({
      by: ["choiceUserId"],
      where: { challengeId },
      _count: true,
    });
    const votesFor = (userId: string) =>
      counted.find((one) => one.choiceUserId === userId)?._count ?? 0;
    return {
      ...fields,
      votes: {
        challenger: votesFor(row.challengerUserId),
        challenged: votesFor(row.challengedUserId),
      },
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

  async listLive(since: Date) {
    const rows = await this.database.arenaChallenge.findMany({
      where: {
        visibility: "PUBLIC",
        status: "ACCEPTED",
        streams: { some: { liveAt: { gte: since }, finishedAt: null } },
      },
      orderBy: [{ respondedAt: "desc" }, { id: "desc" }],
      take: LIVE_NOW_LIMIT,
      select: {
        id: true,
        ruleSet: true,
        amount: true,
        challengerUserId: true,
        challengedUserId: true,
        voteClosesAt: true,
        ...athletes,
      },
    });
    return rows.map(({ challenger, challenged, voteClosesAt: closes, ...fields }) => ({
      ...fields,
      voting: closes !== null,
      challengerNickname: challenger.arenaEnrollment?.nickname ?? null,
      challengedNickname: challenged.arenaEnrollment?.nickname ?? null,
    }));
  }

  async saveStream(challengeId: string, { userId, ...stream }: ArenaStreamRecord): Promise<void> {
    await this.database.$transaction(async (tx) => {
      await lockArenaChallenge(tx, challengeId);
      const before = await tx.arenaChallengeStream.count({
        where: { challengeId, liveAt: { not: null } },
      });
      await tx.arenaChallengeStream.upsert({
        where: { challengeId_userId: { challengeId, userId } },
        create: { challengeId, userId, ...stream },
        update: stream,
      });
      const challenge = await tx.arenaChallenge.findUniqueOrThrow({
        where: { id: challengeId },
        select: {
          visibility: true,
          voteClosesAt: true,
          streams: { select: { liveAt: true, finishedAt: true } },
        },
      });
      const closes = voteClosesAt(challenge.streams);
      // A vote that has ended stays ended.
      const running = !challenge.voteClosesAt || challenge.voteClosesAt > new Date();
      if (closes && running) {
        await tx.arenaChallenge.update({
          where: { id: challengeId },
          data: { voteClosesAt: closes },
        });
      }
      if (!before && stream.liveAt && challenge.visibility === "PUBLIC") {
        await tx.outboxEvent.create({
          data: {
            topic: ARENA_LIVE_NOTIFICATION_TOPIC,
            aggregateType: "ArenaChallenge",
            aggregateId: challengeId,
            payload: { challengeId },
          },
        });
      }
    });
  }

  async deleteStream(challengeId: string, userId: string): Promise<void> {
    await this.database.arenaChallengeStream.deleteMany({ where: { challengeId, userId } });
  }
}
