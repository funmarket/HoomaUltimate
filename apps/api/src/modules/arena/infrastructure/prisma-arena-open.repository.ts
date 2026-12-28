import { ARENA_REPORTS_TO_HIDE } from "@hooma/contracts/arena-live";
import { ARENA_OPEN_NOTIFICATION_TOPIC } from "@hooma/contracts/notifications";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { ArenaOpenRecord, ArenaOpenRepository } from "../application/arena-open.repository.js";
import { lockArenaMembers, notify, pairKey } from "./arena-challenge-writes.js";
import { decodeCursor, encodeCursor } from "./arena-cursor.js";

const OPEN = {
  challenge: { select: { id: true, challengedUserId: true } },
  _count: { select: { takers: true } },
} satisfies Prisma.ArenaOpenChallengeInclude;

const recordOf = ({
  challenge,
  _count,
  ...row
}: Prisma.ArenaOpenChallengeGetPayload<{ include: typeof OPEN }>): ArenaOpenRecord => ({
  ...row,
  takerCount: _count.takers,
  agreed: challenge && { challengeId: challenge.id, opponentUserId: challenge.challengedUserId },
});

const stillOpen = (now: Date) => ({ closedAt: null, hiddenAt: null, expiresAt: { gt: now } });

/** Every answer waits its turn here, after the athletes themselves are locked. */
const lockOpen = (tx: Prisma.TransactionClient, id: string) =>
  tx.$queryRaw(Prisma.sql`SELECT "id" FROM "ArenaOpenChallenge" WHERE "id" = ${id} FOR UPDATE`);

export class PrismaArenaOpenRepository implements ArenaOpenRepository {
  constructor(private readonly database: PrismaClient) {}

  async create({ now, ...data }: Parameters<ArenaOpenRepository["create"]>[0]) {
    return this.database.$transaction(async (tx) => {
      if (!(await lockArenaMembers(tx, [data.userId])).length) return false;
      await tx.arenaOpenChallenge.create({ data: { ...data, createdAt: now } });
      return true;
    });
  }

  async find(id: string) {
    const row = await this.database.arenaOpenChallenge.findUnique({
      where: { id },
      include: OPEN,
    });
    return row && recordOf(row);
  }

  async listForEveryone({
    cursor,
    limit,
    now,
  }: Parameters<ArenaOpenRepository["listForEveryone"]>[0]) {
    const after = cursor ? decodeCursor(cursor) : null;
    if (cursor && !after) return { rows: [], nextCursor: null };
    const found = await this.database.arenaOpenChallenge.findMany({
      where: {
        audience: "EVERYONE",
        ...stillOpen(now),
        ...(after && {
          OR: [{ createdAt: { lt: after.at } }, { createdAt: after.at, id: { lt: after.id } }],
        }),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      include: OPEN,
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      rows: page.map(recordOf),
      nextCursor: found.length > limit && last ? encodeCursor(last.createdAt, last.id) : null,
    };
  }

  async listOwn(userId: string, now: Date) {
    const [posted, taken] = await Promise.all([
      this.database.arenaOpenChallenge.findMany({
        where: { userId, ...stillOpen(now) },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        include: OPEN,
      }),
      this.database.arenaOpenChallengeTaker.findMany({
        where: { userId, openChallenge: stillOpen(now) },
        select: { openChallengeId: true },
      }),
    ]);
    return {
      posted: posted.map(recordOf),
      takenIds: taken.map(({ openChallengeId }) => openChallengeId),
    };
  }

  async listTakers(id: string, limit: number) {
    const found = await this.database.arenaOpenChallengeTaker.findMany({
      where: { openChallengeId: id },
      orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
      take: limit,
      select: { userId: true },
    });
    return found.map(({ userId }) => userId);
  }

  async take(id: string, userId: string, now: Date) {
    return this.database.$transaction(async (tx) => {
      if (!(await lockArenaMembers(tx, [userId])).length) return "NOT_JOINED";
      await lockOpen(tx, id);
      const open = await tx.arenaOpenChallenge.count({
        where: { id, audience: "EVERYONE", userId: { not: userId }, ...stillOpen(now) },
      });
      if (!open) return "CLOSED";
      const { count } = await tx.arenaOpenChallengeTaker.createMany({
        data: { openChallengeId: id, userId },
        skipDuplicates: true,
      });
      if (count) {
        await tx.outboxEvent.create({
          data: {
            topic: ARENA_OPEN_NOTIFICATION_TOPIC,
            aggregateType: "ArenaOpenChallenge",
            aggregateId: id,
            payload: { openChallengeId: id, takerUserId: userId, occurredAt: now.toISOString() },
          },
        });
      }
      return null;
    });
  }

  async leave(id: string, userId: string) {
    await this.database.arenaOpenChallengeTaker.deleteMany({
      where: { openChallengeId: id, userId },
    });
  }

  async agree({
    id,
    ownerUserId,
    opponentUserId,
    visibility,
    now,
  }: Parameters<ArenaOpenRepository["agree"]>[0]) {
    const pair = { challengerUserId: ownerUserId, challengedUserId: opponentUserId };
    return this.database.$transaction(async (tx) => {
      const members = await lockArenaMembers(tx, [ownerUserId, opponentUserId]);
      if (!members.includes(opponentUserId)) return "NOT_JOINED";
      await lockOpen(tx, id);
      const open = await tx.arenaOpenChallenge.findFirst({
        where: {
          id,
          userId: ownerUserId,
          ...stillOpen(now),
          OR: [{ audience: "LINK" }, { takers: { some: { userId: opponentUserId } } }],
        },
        select: {
          audience: true,
          sport: true,
          ruleSet: true,
          amount: true,
          title: true,
          winRule: true,
          rules: true,
          startsAt: true,
          place: true,
          decidedBy: true,
          expiresAt: true,
        },
      });
      if (!open || members.length !== 2) return "CLOSED";
      const { audience, ...terms } = open;
      const { id: challengeId } = await tx.arenaChallenge.create({
        data: {
          ...terms,
          ...pair,
          pairKey: pairKey(pair),
          visibility,
          status: "ACCEPTED",
          respondedAt: now,
        },
        select: { id: true },
      });
      await tx.arenaOpenChallenge.update({ where: { id }, data: { closedAt: now, challengeId } });
      // The one who did not act last hears of it.
      const chosen = audience === "EVERYONE";
      await notify(tx, {
        type: chosen ? "ARENA_OPEN_CHOSEN" : "ARENA_CHALLENGE_ACCEPTED",
        challengeId,
        recipientUserId: chosen ? opponentUserId : ownerUserId,
        actorUserId: chosen ? ownerUserId : opponentUserId,
        occurredAt: now,
      });
      return { challengeId };
    });
  }

  async close(id: string, now: Date) {
    await this.database.arenaOpenChallenge.updateMany({
      where: { id, closedAt: null },
      data: { closedAt: now },
    });
  }

  async report(id: string, reporterUserId: string, now: Date) {
    await this.database.$transaction(async (tx) => {
      await lockOpen(tx, id);
      const where = { openChallengeId: id };
      await tx.arenaOpenChallengeReport.createMany({
        data: { ...where, reporterUserId },
        skipDuplicates: true,
      });
      if ((await tx.arenaOpenChallengeReport.count({ where })) < ARENA_REPORTS_TO_HIDE) return;
      await tx.arenaOpenChallenge.updateMany({
        where: { id, hiddenAt: null },
        data: { hiddenAt: now },
      });
    });
  }
}
