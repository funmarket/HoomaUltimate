import { ARENA_REPORTS_TO_HIDE } from "@hooma/contracts/arena-live";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { ArenaSoloRepository } from "../application/arena-solo.repository.js";
import { lockArenaMembers } from "./arena-challenge-writes.js";

const LIVE_NOW_LIMIT = 20;
const CIRCLE_LIMIT = 50;

export class PrismaArenaSoloRepository implements ArenaSoloRepository {
  constructor(private readonly database: PrismaClient) {}

  async start(input: Parameters<ArenaSoloRepository["start"]>[0]) {
    return this.database.$transaction(async (tx) => {
      const { userId, startedAt } = input;
      if (!(await lockArenaMembers(tx, [userId])).length) return null;
      await tx.arenaSoloLive.updateMany({
        where: { userId, finishedAt: null },
        data: { finishedAt: startedAt },
      });
      return tx.arenaSoloLive.create({ data: input });
    });
  }

  find(id: string) {
    return this.database.arenaSoloLive.findUnique({ where: { id } });
  }

  findOwn(userId: string, since: Date) {
    return this.database.arenaSoloLive.findFirst({
      where: { userId, finishedAt: null, startedAt: { gt: since } },
      orderBy: { startedAt: "desc" },
    });
  }

  list(since: Date) {
    return this.database.arenaSoloLive.findMany({
      where: { finishedAt: null, hiddenAt: null, startedAt: { gt: since } },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take: LIVE_NOW_LIMIT,
    });
  }

  async finish(id: string, now: Date) {
    await this.database.arenaSoloLive.updateMany({
      where: { id, finishedAt: null },
      data: { finishedAt: now },
    });
  }

  async listCircle(id: string) {
    const found = await this.database.arenaSoloLiveCircle.findMany({
      where: { soloLiveId: id },
      orderBy: [{ createdAt: "asc" }, { userId: "asc" }],
      take: CIRCLE_LIMIT,
      select: { userId: true },
    });
    return found.map(({ userId }) => userId);
  }

  async stepIn(id: string, userId: string) {
    return this.database.$transaction(async (tx) => {
      if (!(await lockArenaMembers(tx, [userId])).length) return false;
      await tx.arenaSoloLiveCircle.createMany({
        data: { soloLiveId: id, userId },
        skipDuplicates: true,
      });
      return true;
    });
  }

  async stepOut(id: string, userId: string) {
    await this.database.arenaSoloLiveCircle.deleteMany({ where: { soloLiveId: id, userId } });
  }

  async report(id: string, reporterUserId: string, now: Date) {
    await this.database.$transaction(async (tx) => {
      await tx.$queryRaw(
        Prisma.sql`SELECT "id" FROM "ArenaSoloLive" WHERE "id" = ${id} FOR UPDATE`,
      );
      const where = { soloLiveId: id };
      await tx.arenaSoloLiveReport.createMany({
        data: { ...where, reporterUserId },
        skipDuplicates: true,
      });
      if ((await tx.arenaSoloLiveReport.count({ where })) < ARENA_REPORTS_TO_HIDE) return;
      await tx.arenaSoloLive.updateMany({
        where: { id, hiddenAt: null },
        data: { hiddenAt: now },
      });
    });
  }
}
