import { ARENA_CHALLENGE_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import type { ArenaChallengeRuleSet, ArenaRivalrySummary } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  ArenaChallengePageRecord,
  ArenaChallengeRecord,
  ArenaChallengeRepository,
} from "../application/arena-challenge.repository.js";

const PAGE_SIZE = 25;
const EXPIRY_BATCH_SIZE = 100;
const participantWhere = (userId: string): Prisma.ArenaChallengeWhereInput => ({
  OR: [{ challengerUserId: userId }, { challengedUserId: userId }],
});
const challengeInclude = {
  challenger: {
    select: {
      arenaEnrollment: {
        select: { nickname: true, withdrawnAt: true, sports: { select: { sport: true } } },
      },
    },
  },
  challenged: {
    select: {
      arenaEnrollment: {
        select: { nickname: true, withdrawnAt: true, sports: { select: { sport: true } } },
      },
    },
  },
  resultProposals: {
    orderBy: { revision: "asc" as const },
  },
} as const;

type ChallengeRow = Prisma.ArenaChallengeGetPayload<{ include: typeof challengeInclude }>;

function currentNickname(enrollment: { nickname: string | null; withdrawnAt: Date | null } | null) {
  return enrollment && !enrollment.withdrawnAt ? enrollment.nickname : null;
}

function isEnrolled(
  enrollment: { withdrawnAt: Date | null; sports: Array<{ sport: string }> } | null,
  sport: string,
) {
  return Boolean(
    enrollment && !enrollment.withdrawnAt && enrollment.sports.some((item) => item.sport === sport),
  );
}

function mapChallenge(row: ChallengeRow): ArenaChallengeRecord {
  return {
    id: row.id,
    sport: row.sport as AthletesSport,
    ruleSet: row.ruleSet,
    amount: row.amount,
    startsAt: row.startsAt,
    place: row.place,
    challengerUserId: row.challengerUserId,
    challengedUserId: row.challengedUserId,
    status: row.status,
    challengerNickname: currentNickname(row.challenger.arenaEnrollment),
    challengedNickname: currentNickname(row.challenged.arenaEnrollment),
    challengerEnrolled: isEnrolled(row.challenger.arenaEnrollment, row.sport),
    challengedEnrolled: isEnrolled(row.challenged.arenaEnrollment, row.sport),
    expiresAt: row.expiresAt,
    respondedAt: row.respondedAt,
    cancelledAt: row.cancelledAt,
    createdAt: row.createdAt,
    resultProposals: row.resultProposals.map((proposal) => ({
      id: proposal.id,
      revision: proposal.revision,
      submittedByUserId: proposal.submittedByUserId,
      challengerScore: proposal.challengerScore,
      challengedScore: proposal.challengedScore,
      status: proposal.status,
      respondedByUserId: proposal.respondedByUserId,
      createdAt: proposal.createdAt,
      respondedAt: proposal.respondedAt,
    })),
  };
}

async function notify(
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

/**
 * Which of these athletes take part in Arena with this sport. Their enrollment rows are locked in
 * stable user-id order, so withdrawal and challenge actions serialize.
 */
async function lockActiveEnrollments(
  tx: Prisma.TransactionClient,
  userIds: readonly string[],
  sport: AthletesSport,
): Promise<readonly string[]> {
  const uniqueIds = [...new Set(userIds)].sort();
  const rows = await tx.$queryRaw<Array<{ userId: string }>>(Prisma.sql`
    SELECT enrollment."userId"
    FROM "ArenaEnrollment" enrollment
    JOIN "ArenaEnrollmentSport" selected
      ON selected."enrollmentId" = enrollment."id"
    WHERE enrollment."userId" IN (${Prisma.join(uniqueIds)})
      AND enrollment."withdrawnAt" IS NULL
      AND selected."sport" = ${sport}::"AthletesSport"
    ORDER BY enrollment."userId"
    FOR UPDATE OF enrollment
  `);
  return rows.map(({ userId }) => userId);
}

function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(JSON.stringify([createdAt.toISOString(), id])).toString("base64url");
}

function decodeCursor(cursor: string): { createdAt: Date; id: string } | null {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === "string" &&
      typeof parsed[1] === "string" &&
      !Number.isNaN(Date.parse(parsed[0])) &&
      parsed[1].length > 0
    ) {
      return { createdAt: new Date(parsed[0]), id: parsed[1] };
    }
  } catch {
    // Invalid and stale cursors share the same empty result response at the service boundary.
  }
  return null;
}

type PendingChallenge = Parameters<ArenaChallengeRepository["createPending"]>[0];

const pairKey = (pair: Pick<PendingChallenge, "challengerUserId" | "challengedUserId">) =>
  [pair.challengerUserId, pair.challengedUserId].sort().join(":");

export class PrismaArenaChallengeRepository implements ArenaChallengeRepository {
  constructor(private readonly database: PrismaClient) {}

  private async expireDueForUser(tx: Prisma.TransactionClient, userId: string, now: Date) {
    const due = await tx.arenaChallenge.findMany({
      where: {
        status: "PENDING",
        expiresAt: { lte: now },
        OR: [{ challengerUserId: userId }, { challengedUserId: userId }],
      },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      take: EXPIRY_BATCH_SIZE,
      select: { id: true, challengerUserId: true, challengedUserId: true },
    });
    for (const challenge of due) {
      const changed = await tx.arenaChallenge.updateMany({
        where: { id: challenge.id, status: "PENDING", expiresAt: { lte: now } },
        data: { status: "EXPIRED", updatedAt: now },
      });
      if (changed.count === 1) {
        for (const recipientUserId of [challenge.challengerUserId, challenge.challengedUserId]) {
          await notify(tx, {
            type: "ARENA_CHALLENGE_EXPIRED",
            challengeId: challenge.id,
            recipientUserId,
            actorUserId: null,
            occurredAt: now,
          });
        }
      }
    }
  }

  private async getById(tx: Prisma.TransactionClient, id: string) {
    const row = await tx.arenaChallenge.findUnique({ where: { id }, include: challengeInclude });
    return row ? mapChallenge(row) : null;
  }

  async createPending(
    input: PendingChallenge,
  ): Promise<ArenaChallengeRecord | "SPORT_MISSING" | null> {
    if (input.challengerUserId === input.challengedUserId) return null;
    return this.unlessAlreadyPending(async (tx) => {
      await this.expireDueForUser(tx, input.challengerUserId, input.now);
      await this.expireDueForUser(tx, input.challengedUserId, input.now);
      const active = await lockActiveEnrollments(
        tx,
        [input.challengerUserId, input.challengedUserId],
        input.sport,
      );
      if (!active.includes(input.challengerUserId)) return "SPORT_MISSING";
      if (active.length !== 2) return null;
      const duplicate = await tx.arenaChallenge.findFirst({
        where: { sport: input.sport, pairKey: pairKey(input), status: "PENDING" },
        select: { id: true },
      });
      return duplicate ? null : this.open(tx, input);
    });
  }

  async counterPending(input: {
    challengeId: string;
    actorUserId: string;
    startsAt: Date | null;
    place: string | null;
    now: Date;
    expiresAt: Date;
  }): Promise<ArenaChallengeRecord | null> {
    const { challengeId, actorUserId, ...meeting } = input;
    return this.unlessAlreadyPending(async (tx) => {
      const current = await tx.arenaChallenge.findUnique({
        where: { id: challengeId },
        select: {
          challengerUserId: true,
          challengedUserId: true,
          sport: true,
          ruleSet: true,
          amount: true,
        },
      });
      if (!current || current.challengedUserId !== actorUserId) return null;
      const sport = current.sport as AthletesSport;
      const active = await lockActiveEnrollments(
        tx,
        [current.challengerUserId, actorUserId],
        sport,
      );
      if (active.length !== 2) return null;
      // Only one answer to an invitation can win: this one, accept, decline or cancel.
      const closed = await tx.arenaChallenge.updateMany({
        where: { id: challengeId, status: "PENDING", expiresAt: { gt: input.now } },
        data: { status: "DECLINED", respondedAt: input.now, updatedAt: input.now },
      });
      if (closed.count !== 1) return null;
      return this.open(tx, {
        ...meeting,
        sport,
        ruleSet: current.ruleSet,
        amount: current.amount,
        challengerUserId: actorUserId,
        challengedUserId: current.challengerUserId,
      });
    });
  }

  /** Two athletes have one open challenge in a sport. The database refuses a second one. */
  private async unlessAlreadyPending<T>(
    work: (tx: Prisma.TransactionClient) => Promise<T>,
  ): Promise<T | null> {
    try {
      return await this.database.$transaction(work);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return null;
      }
      throw error;
    }
  }

  private async open(tx: Prisma.TransactionClient, input: PendingChallenge) {
    const { now, ...data } = input;
    const { id } = await tx.arenaChallenge.create({
      data: { ...data, pairKey: pairKey(input) },
      select: { id: true },
    });
    await notify(tx, {
      type: "ARENA_CHALLENGE_RECEIVED",
      challengeId: id,
      recipientUserId: input.challengedUserId,
      actorUserId: input.challengerUserId,
      occurredAt: now,
    });
    return this.getById(tx, id);
  }

  async listForUser(
    userId: string,
    cursor: string | undefined,
    now: Date,
  ): Promise<ArenaChallengePageRecord> {
    const decoded = cursor ? decodeCursor(cursor) : null;
    return this.database.$transaction(async (tx) => {
      await this.expireDueForUser(tx, userId, now);
      const rows = await tx.arenaChallenge.findMany({
        where: {
          AND: [
            participantWhere(userId),
            ...(cursor && !decoded ? [{ id: "__invalid_arena_challenge_cursor__" }] : []),
            ...(decoded
              ? [
                  {
                    OR: [
                      { createdAt: { lt: decoded.createdAt } },
                      { createdAt: decoded.createdAt, id: { lt: decoded.id } },
                    ],
                  },
                ]
              : []),
          ],
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: PAGE_SIZE + 1,
        include: challengeInclude,
      });
      const page = rows.slice(0, PAGE_SIZE);
      return {
        items: page.map((row) => mapChallenge(row)),
        nextCursor:
          rows.length > PAGE_SIZE && page.length
            ? encodeCursor(page[page.length - 1]!.createdAt, page[page.length - 1]!.id)
            : null,
      };
    });
  }

  async listHomeChallenges(userId: string, now: Date): Promise<ArenaChallengeRecord[]> {
    const rows = await this.database.arenaChallenge.findMany({
      where: {
        AND: [
          participantWhere(userId),
          {
            OR: [
              { status: { in: ["ACCEPTED", "RESULT_PENDING"] } },
              { status: "PENDING", expiresAt: { gt: now } },
            ],
          },
        ],
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: PAGE_SIZE,
      include: challengeInclude,
    });
    return rows.map(mapChallenge);
  }

  async getForUser(
    challengeId: string,
    userId: string,
    now: Date,
  ): Promise<ArenaChallengeRecord | null> {
    return this.database.$transaction(async (tx) => {
      const due = await tx.arenaChallenge.findFirst({
        where: { id: challengeId, status: "PENDING", expiresAt: { lte: now } },
        select: { id: true, challengerUserId: true, challengedUserId: true },
      });
      if (due) {
        const changed = await tx.arenaChallenge.updateMany({
          where: { id: due.id, status: "PENDING", expiresAt: { lte: now } },
          data: { status: "EXPIRED", updatedAt: now },
        });
        if (changed.count === 1) {
          for (const recipientUserId of [due.challengerUserId, due.challengedUserId]) {
            await notify(tx, {
              type: "ARENA_CHALLENGE_EXPIRED",
              challengeId: due.id,
              recipientUserId,
              actorUserId: null,
              occurredAt: now,
            });
          }
        }
      }
      const row = await tx.arenaChallenge.findFirst({
        where: {
          id: challengeId,
          OR: [{ challengerUserId: userId }, { challengedUserId: userId }],
        },
        include: challengeInclude,
      });
      return row ? mapChallenge(row) : null;
    });
  }

  async getRivalrySummary(
    challengeId: string,
    userId: string,
    lowerWins: boolean,
  ): Promise<ArenaRivalrySummary | null> {
    type SummaryRow = {
      meetings: number;
      wins: number;
      draws: number;
      losses: number;
      viewerBestScore: number | null;
      opponentBestScore: number | null;
      latestViewerScore: number | null;
      latestOpponentScore: number | null;
      latestConfirmedAt: Date | null;
    };
    const better = Prisma.raw(lowerWins ? "<" : ">");
    const worse = Prisma.raw(lowerWins ? ">" : "<");
    const best = Prisma.raw(lowerWins ? "MIN" : "MAX");
    const rows = await this.database.$queryRaw<SummaryRow[]>(Prisma.sql`
      WITH anchor AS (
        SELECT "pairKey", "sport", "ruleSet", "amount", "challengerUserId", "challengedUserId"
        FROM "ArenaChallenge"
        WHERE "id" = ${challengeId}
          AND "status" = 'COMPLETED'
          AND (${userId} = "challengerUserId" OR ${userId} = "challengedUserId")
      ), confirmed AS (
        SELECT challenge."id", proposal."respondedAt",
          CASE WHEN challenge."challengerUserId" = ${userId}
            THEN proposal."challengerRepetitions" ELSE proposal."challengedRepetitions" END
            AS "viewerScore",
          CASE WHEN challenge."challengerUserId" = ${userId}
            THEN proposal."challengedRepetitions" ELSE proposal."challengerRepetitions" END
            AS "opponentScore"
        FROM anchor
        JOIN "ArenaChallenge" challenge
          ON challenge."pairKey" = anchor."pairKey"
          AND challenge."sport" = anchor."sport"
          AND challenge."ruleSet" = anchor."ruleSet"
          AND challenge."amount" IS NOT DISTINCT FROM anchor."amount"
          AND challenge."status" = 'COMPLETED'
        JOIN "ArenaChallengeResultProposal" proposal
          ON proposal."challengeId" = challenge."id"
          AND proposal."status" = 'CONFIRMED'
      )
      SELECT
        COUNT(*)::int AS meetings,
        COUNT(*) FILTER (WHERE "viewerScore" ${better} "opponentScore")::int AS wins,
        COUNT(*) FILTER (WHERE "viewerScore" = "opponentScore")::int AS draws,
        COUNT(*) FILTER (WHERE "viewerScore" ${worse} "opponentScore")::int AS losses,
        ${best}("viewerScore")::int AS "viewerBestScore",
        ${best}("opponentScore")::int AS "opponentBestScore",
        (SELECT "viewerScore" FROM confirmed
          ORDER BY "respondedAt" DESC NULLS LAST, "id" DESC LIMIT 1)::int
          AS "latestViewerScore",
        (SELECT "opponentScore" FROM confirmed
          ORDER BY "respondedAt" DESC NULLS LAST, "id" DESC LIMIT 1)::int
          AS "latestOpponentScore",
        (SELECT "respondedAt" FROM confirmed
          ORDER BY "respondedAt" DESC NULLS LAST, "id" DESC LIMIT 1)
          AS "latestConfirmedAt"
      FROM confirmed
    `);
    const row = rows[0];
    if (
      !row ||
      row.meetings === 0 ||
      row.latestViewerScore === null ||
      row.latestOpponentScore === null ||
      !row.latestConfirmedAt
    ) {
      return null;
    }
    return {
      meetings: row.meetings,
      wins: row.wins,
      draws: row.draws,
      losses: row.losses,
      viewerBestScore: row.viewerBestScore,
      opponentBestScore: row.opponentBestScore,
      latestViewerScore: row.latestViewerScore,
      latestOpponentScore: row.latestOpponentScore,
      latestConfirmedAt: row.latestConfirmedAt.toISOString(),
    };
  }

  async transitionPending(input: {
    challengeId: string;
    actorUserId: string;
    action: "ACCEPT" | "DECLINE" | "CANCEL";
    now: Date;
  }): Promise<ArenaChallengeRecord | null> {
    return this.database.$transaction(async (tx) => {
      const current = await tx.arenaChallenge.findUnique({
        where: { id: input.challengeId },
        select: {
          challengerUserId: true,
          challengedUserId: true,
          sport: true,
          status: true,
          expiresAt: true,
        },
      });
      if (!current) return null;
      const role =
        input.actorUserId === current.challengerUserId
          ? "CHALLENGER"
          : input.actorUserId === current.challengedUserId
            ? "CHALLENGED"
            : null;
      if (!role || current.status !== "PENDING") return null;
      if (input.action === "ACCEPT" || input.action === "DECLINE") {
        if (role !== "CHALLENGED") return null;
      } else if (role !== "CHALLENGER") {
        return null;
      }
      if (input.action === "ACCEPT" || input.action === "DECLINE") {
        if (
          (
            await lockActiveEnrollments(
              tx,
              [current.challengerUserId, current.challengedUserId],
              current.sport as AthletesSport,
            )
          ).length !== 2
        ) {
          return null;
        }
      }
      if (current.status === "PENDING" && current.expiresAt <= input.now) {
        const expired = await tx.arenaChallenge.updateMany({
          where: { id: input.challengeId, status: "PENDING", expiresAt: { lte: input.now } },
          data: { status: "EXPIRED", updatedAt: input.now },
        });
        if (expired.count === 1) {
          for (const recipientUserId of [current.challengerUserId, current.challengedUserId]) {
            await notify(tx, {
              type: "ARENA_CHALLENGE_EXPIRED",
              challengeId: input.challengeId,
              recipientUserId,
              actorUserId: null,
              occurredAt: input.now,
            });
          }
        }
        return this.getById(tx, input.challengeId);
      }
      const status =
        input.action === "ACCEPT"
          ? "ACCEPTED"
          : input.action === "DECLINE"
            ? "DECLINED"
            : "CANCELLED";
      const changed = await tx.arenaChallenge.updateMany({
        where: { id: input.challengeId, status: "PENDING", expiresAt: { gt: input.now } },
        data: {
          status,
          ...(input.action === "CANCEL" ? { cancelledAt: input.now } : { respondedAt: input.now }),
          updatedAt: input.now,
        },
      });
      if (changed.count !== 1) return null;
      const recipientUserId =
        role === "CHALLENGER" ? current.challengedUserId : current.challengerUserId;
      await notify(tx, {
        type:
          input.action === "ACCEPT"
            ? "ARENA_CHALLENGE_ACCEPTED"
            : input.action === "DECLINE"
              ? "ARENA_CHALLENGE_DECLINED"
              : "ARENA_CHALLENGE_CANCELLED",
        challengeId: input.challengeId,
        recipientUserId,
        actorUserId: input.actorUserId,
        occurredAt: input.now,
      });
      return this.getById(tx, input.challengeId);
    });
  }

  async submitResult(input: {
    challengeId: string;
    actorUserId: string;
    challengerScore: number;
    challengedScore: number;
    now: Date;
  }): Promise<ArenaChallengeRecord | null> {
    return this.database.$transaction(async (tx) => {
      const current = await tx.arenaChallenge.findUnique({
        where: { id: input.challengeId },
        select: {
          challengerUserId: true,
          challengedUserId: true,
          sport: true,
          status: true,
        },
      });
      if (
        !current ||
        ![current.challengerUserId, current.challengedUserId].includes(input.actorUserId) ||
        (current.status !== "ACCEPTED" && current.status !== "RESULT_PENDING")
      ) {
        return null;
      }
      if (
        (
          await lockActiveEnrollments(
            tx,
            [current.challengerUserId, current.challengedUserId],
            current.sport as AthletesSport,
          )
        ).length !== 2
      ) {
        return null;
      }
      const pending = await tx.arenaChallengeResultProposal.findFirst({
        where: { challengeId: input.challengeId, status: "PENDING_CONFIRMATION" },
        orderBy: { revision: "desc" },
      });
      let revision = 1;
      if (pending) {
        if (pending.submittedByUserId !== input.actorUserId) return null;
        const superseded = await tx.arenaChallengeResultProposal.updateMany({
          where: { id: pending.id, revision: pending.revision, status: "PENDING_CONFIRMATION" },
          data: { status: "SUPERSEDED" },
        });
        if (superseded.count !== 1) return null;
        revision = pending.revision + 1;
      } else {
        const latest = await tx.arenaChallengeResultProposal.findFirst({
          where: { challengeId: input.challengeId },
          orderBy: { revision: "desc" },
          select: { revision: true },
        });
        revision = (latest?.revision ?? 0) + 1;
      }
      await tx.arenaChallengeResultProposal.create({
        data: {
          challengeId: input.challengeId,
          revision,
          submittedByUserId: input.actorUserId,
          challengerScore: input.challengerScore,
          challengedScore: input.challengedScore,
        },
      });
      const changed = await tx.arenaChallenge.updateMany({
        where: { id: input.challengeId, status: { in: ["ACCEPTED", "RESULT_PENDING"] } },
        data: { status: "RESULT_PENDING", updatedAt: input.now },
      });
      if (changed.count !== 1) return null;
      const recipientUserId =
        input.actorUserId === current.challengerUserId
          ? current.challengedUserId
          : current.challengerUserId;
      await notify(tx, {
        type: "ARENA_RESULT_PROPOSED",
        challengeId: input.challengeId,
        recipientUserId,
        actorUserId: input.actorUserId,
        occurredAt: input.now,
      });
      return this.getById(tx, input.challengeId);
    });
  }

  async respondToResult(input: {
    challengeId: string;
    actorUserId: string;
    revision: number;
    action: "CONFIRM" | "DISPUTE";
    now: Date;
  }): Promise<ArenaChallengeRecord | null> {
    return this.database.$transaction(async (tx) => {
      const current = await tx.arenaChallenge.findUnique({
        where: { id: input.challengeId },
        select: {
          challengerUserId: true,
          challengedUserId: true,
          sport: true,
          status: true,
        },
      });
      if (
        !current ||
        ![current.challengerUserId, current.challengedUserId].includes(input.actorUserId) ||
        current.status !== "RESULT_PENDING"
      ) {
        return null;
      }
      if (
        (
          await lockActiveEnrollments(
            tx,
            [current.challengerUserId, current.challengedUserId],
            current.sport as AthletesSport,
          )
        ).length !== 2
      ) {
        return null;
      }
      const proposal = await tx.arenaChallengeResultProposal.findFirst({
        where: {
          challengeId: input.challengeId,
          revision: input.revision,
          status: "PENDING_CONFIRMATION",
        },
      });
      if (!proposal || proposal.submittedByUserId === input.actorUserId) return null;
      const nextProposalStatus = input.action === "CONFIRM" ? "CONFIRMED" : "DISPUTED";
      const updateProposal = await tx.arenaChallengeResultProposal.updateMany({
        where: {
          id: proposal.id,
          revision: input.revision,
          status: "PENDING_CONFIRMATION",
        },
        data: {
          status: nextProposalStatus,
          respondedByUserId: input.actorUserId,
          respondedAt: input.now,
        },
      });
      if (updateProposal.count !== 1) return null;
      const nextChallengeStatus = input.action === "CONFIRM" ? "COMPLETED" : "DISPUTED";
      const updateChallenge = await tx.arenaChallenge.updateMany({
        where: { id: input.challengeId, status: "RESULT_PENDING" },
        data: { status: nextChallengeStatus, updatedAt: input.now },
      });
      if (updateChallenge.count !== 1) return null;
      await notify(tx, {
        type: input.action === "CONFIRM" ? "ARENA_RESULT_CONFIRMED" : "ARENA_RESULT_DISPUTED",
        challengeId: input.challengeId,
        recipientUserId: proposal.submittedByUserId,
        actorUserId: input.actorUserId,
        occurredAt: input.now,
      });
      return this.getById(tx, input.challengeId);
    });
  }
}
