import type { ArenaChallengeVisibility, ArenaRivalrySummary } from "@hooma/contracts/arena";
import { ARENA_REPORTS_TO_HIDE } from "@hooma/contracts/arena-live";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  ArenaChallengePageRecord,
  ArenaChallengeRecord,
  ArenaChallengeRepository,
} from "../application/arena-challenge.repository.js";
import { challengeInclude, mapChallenge } from "./arena-challenge-record.js";
import { lockArenaChallenge, lockArenaMembers, notify, pairKey } from "./arena-challenge-writes.js";
import { decodeCursor, encodeCursor } from "./arena-cursor.js";

const PAGE_SIZE = 25;
const EXPIRY_BATCH_SIZE = 100;
const participantWhere = (userId: string): Prisma.ArenaChallengeWhereInput => ({
  OR: [{ challengerUserId: userId }, { challengedUserId: userId }],
});
type PendingChallenge = Parameters<ArenaChallengeRepository["createPending"]>[0];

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
    return this.database.$transaction(async (tx) => {
      await this.expireDueForUser(tx, input.challengerUserId, input.now);
      await this.expireDueForUser(tx, input.challengedUserId, input.now);
      const members = await lockArenaMembers(tx, [input.challengerUserId, input.challengedUserId]);
      if (!members.includes(input.challengerUserId)) return "SPORT_MISSING";
      return members.length === 2 ? this.open(tx, input) : null;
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
    return this.database.$transaction(async (tx) => {
      const current = await tx.arenaChallenge.findUnique({
        where: { id: challengeId },
        select: {
          challengerUserId: true,
          challengedUserId: true,
          sport: true,
          ruleSet: true,
          amount: true,
          title: true,
          winRule: true,
          rules: true,
          visibility: true,
          decidedBy: true,
        },
      });
      if (!current || current.challengedUserId !== actorUserId) return null;
      const sport = current.sport as AthletesSport;
      const members = await lockArenaMembers(tx, [current.challengerUserId, actorUserId]);
      if (members.length !== 2) return null;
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
        title: current.title,
        winRule: current.winRule,
        rules: current.rules,
        visibility: current.visibility,
        decidedBy: current.decidedBy,
        challengerUserId: actorUserId,
        challengedUserId: current.challengerUserId,
      });
    });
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
                      { createdAt: { lt: decoded.at } },
                      { createdAt: decoded.at, id: { lt: decoded.id } },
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
              { status: { in: ["ACCEPTED", "RESULT_PENDING", "DISPUTED"] } },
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
  ): Promise<ArenaRivalrySummary> {
    const best = Prisma.raw(lowerWins ? "MIN" : "MAX");
    const [summary] = await this.database.$queryRaw<ArenaRivalrySummary[]>(Prisma.sql`
      WITH met AS (
        SELECT challenge."crowdWinnerUserId" AS "winnerUserId", proposal."mine", proposal."theirs"
        FROM (SELECT * FROM "ArenaChallenge" WHERE "id" = ${challengeId}) anchor
        JOIN "ArenaChallenge" challenge
          ON challenge."pairKey" = anchor."pairKey"
          AND challenge."status" = 'COMPLETED'
          AND challenge."resolution" <> 'NO_RESULT'
        LEFT JOIN LATERAL (
          SELECT
            CASE WHEN challenge."challengerUserId" = ${userId}
              THEN "challengerRepetitions" ELSE "challengedRepetitions" END AS "mine",
            CASE WHEN challenge."challengerUserId" = ${userId}
              THEN "challengedRepetitions" ELSE "challengerRepetitions" END AS "theirs"
          FROM "ArenaChallengeResultProposal"
          WHERE "challengeId" = challenge."id" AND "status" = 'CONFIRMED'
            AND challenge."ruleSet" = anchor."ruleSet"
            AND challenge."amount" IS NOT DISTINCT FROM anchor."amount"
            AND lower(challenge."title") IS NOT DISTINCT FROM lower(anchor."title")
          ORDER BY "revision" DESC LIMIT 1
        ) proposal ON true
      )
      SELECT
        COUNT(*)::int AS "meetings",
        COUNT(*) FILTER (WHERE "winnerUserId" = ${userId})::int AS "wins",
        COUNT(*) FILTER (WHERE "winnerUserId" IS NULL)::int AS "draws",
        COUNT(*) FILTER (WHERE "winnerUserId" <> ${userId})::int AS "losses",
        ${best}("mine")::int AS "viewerBestScore",
        ${best}("theirs")::int AS "opponentBestScore"
      FROM met
    `);
    return summary!;
  }

  async transitionPending(input: {
    challengeId: string;
    actorUserId: string;
    action: "ACCEPT" | "DECLINE" | "CANCEL";
    visibility: ArenaChallengeVisibility;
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
          decidedBy: true,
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
        const athletes = [current.challengerUserId, current.challengedUserId];
        if ((await lockArenaMembers(tx, athletes)).length !== 2) {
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
          ...(input.action === "ACCEPT" &&
          input.visibility !== "PUBLIC" &&
          current.decidedBy === "ATHLETES"
            ? { visibility: "PRIVATE" as const }
            : {}),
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

  async report(challengeId: string, reporterUserId: string, now: Date) {
    return this.database.$transaction(async (tx) => {
      await lockArenaChallenge(tx, challengeId);
      const named = await tx.arenaChallenge.count({
        where: {
          id: challengeId,
          visibility: "PUBLIC",
          OR: [{ title: { not: null } }, { rules: { isEmpty: false } }],
          status: { in: ["ACCEPTED", "RESULT_PENDING", "COMPLETED"] },
          NOT: participantWhere(reporterUserId),
        },
      });
      if (!named) return false;
      await tx.arenaChallengeReport.createMany({
        data: { challengeId, reporterUserId },
        skipDuplicates: true,
      });
      if (
        (await tx.arenaChallengeReport.count({ where: { challengeId } })) >= ARENA_REPORTS_TO_HIDE
      )
        await tx.arenaChallenge.updateMany({
          where: { id: challengeId, hiddenAt: null },
          data: { hiddenAt: now },
        });
      return true;
    });
  }

  async makePrivate(challengeId: string, actorUserId: string) {
    return this.database.$transaction(async (tx) => {
      const changed = await tx.arenaChallenge.updateMany({
        where: {
          id: challengeId,
          ...participantWhere(actorUserId),
          // Nobody hides a live challenge from the people who are to decide it.
          NOT: { decidedBy: "CROWD", status: { in: ["PENDING", "ACCEPTED"] } },
        },
        data: { visibility: "PRIVATE" },
      });
      return changed.count === 1 ? this.getById(tx, challengeId) : null;
    });
  }
}
