import { ARENA_REPORTS_TO_HIDE } from "@hooma/contracts/arena-live";
import { ARENA_LIVE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type {
  ArenaLiveChallengeRecord,
  ArenaLiveRepository,
  ArenaStreamRecord,
} from "../application/arena-live.repository.js";
import { voteClosesAt } from "../domain/arena-vote-window.js";
import { lockArenaChallenge } from "./arena-challenge-writes.js";

const LIVE_NOW_LIMIT = 20;
const athletes = {
  challenger: { select: { arenaEnrollment: { select: { nickname: true } } } },
  challenged: { select: { arenaEnrollment: { select: { nickname: true } } } },
} as const;

const streamFields = {
  streams: {
    select: { userId: true, provider: true, ref: true, liveAt: true, finishedAt: true },
  },
  streamReports: { select: { streamUserId: true } },
} as const;

/** Athletes whose video enough members reported, and the other one when both share that video. */
function hiddenAthletes({
  streams,
  streamReports,
}: {
  streams: { userId: string; provider: string; ref: string }[];
  streamReports: { streamUserId: string }[];
}): string[] {
  const address = ({ provider, ref }: (typeof streams)[number]) => `${provider}:${ref}`;
  const hidden = new Set(
    streams
      .filter(
        ({ userId }) =>
          streamReports.filter((report) => report.streamUserId === userId).length >=
          ARENA_REPORTS_TO_HIDE,
      )
      .map(address),
  );
  return streams.filter((stream) => hidden.has(address(stream))).map(({ userId }) => userId);
}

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
        decidedBy: true,
        startsAt: true,
        challengerUserId: true,
        challengedUserId: true,
        voteClosesAt: true,
        challengerVotes: true,
        challengedVotes: true,
        resolution: true,
        winnerUserId: true,
        _count: { select: { votes: true } },
        ...athletes,
        ...streamFields,
      },
    });
    if (!row) return null;
    const { challenger, challenged, challengerVotes, challengedVotes, _count, ...fields } = row;
    return {
      ...fields,
      hiddenUserIds: hiddenAthletes(row),
      voteCount: _count.votes,
      tally:
        challengerVotes !== null && challengedVotes !== null
          ? { challenger: challengerVotes, challenged: challengedVotes }
          : null,
      challengerNickname: challenger.arenaEnrollment?.nickname ?? null,
      challengedNickname: challenged.arenaEnrollment?.nickname ?? null,
    };
  }

  async listLive(since: Date) {
    const rows = await this.database.arenaChallenge.findMany({
      where: {
        visibility: "PUBLIC",
        status: "ACCEPTED",
        decidedBy: "CROWD",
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
        ...streamFields,
      },
    });
    return rows
      .filter((row) => {
        const hidden = hiddenAthletes(row);
        return row.streams.some(
          ({ userId, liveAt, finishedAt }) =>
            liveAt && liveAt >= since && !finishedAt && !hidden.includes(userId),
        );
      })
      .map((row) => ({
        id: row.id,
        ruleSet: row.ruleSet,
        amount: row.amount,
        challengerUserId: row.challengerUserId,
        challengedUserId: row.challengedUserId,
        voting: row.voteClosesAt !== null,
        challengerNickname: row.challenger.arenaEnrollment?.nickname ?? null,
        challengedNickname: row.challenged.arenaEnrollment?.nickname ?? null,
      }));
  }

  async saveStream(
    challengeId: string,
    { userId, ...stream }: ArenaStreamRecord,
  ): Promise<boolean> {
    return this.database.$transaction(async (tx) => {
      await lockArenaChallenge(tx, challengeId);
      // The vote or a no-show may have ended it since the athlete's page was read.
      const running = await tx.arenaChallenge.count({
        where: { id: challengeId, status: "ACCEPTED", decidedBy: "CROWD" },
      });
      if (!running) return false;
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
      const open = !challenge.voteClosesAt || challenge.voteClosesAt > new Date();
      if (closes && open) {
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
      return true;
    });
  }

  async deleteStream(challengeId: string, userId: string): Promise<boolean> {
    return this.database.$transaction(async (tx) => {
      await lockArenaChallenge(tx, challengeId);
      const voting = await tx.arenaChallenge.count({
        where: { id: challengeId, voteClosesAt: { not: null } },
      });
      if (voting) return false;
      await tx.arenaChallengeStream.deleteMany({ where: { challengeId, userId } });
      return true;
    });
  }

  async reportStream(challengeId: string, streamUserId: string, reporterUserId: string) {
    await this.database.arenaStreamReport.createMany({
      data: { challengeId, streamUserId, reporterUserId },
      skipDuplicates: true,
    });
  }
}
