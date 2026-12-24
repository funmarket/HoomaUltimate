import type { TrainingItem, TrainingResult, TrainingSetInput } from "@hooma/contracts/training";
import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  TrainingRepository,
  TrainingSessionInput,
  TrainingSessionPosition,
  TrainingSessionRecord,
  TrainingSetRecord,
} from "../application/training.repository.js";

const setSelect = {
  id: true,
  name: true,
  items: true,
  rounds: true,
  restSeconds: true,
  updatedAt: true,
} as const;
const sessionSelect = {
  id: true,
  name: true,
  items: true,
  rounds: true,
  startedAt: true,
  endedAt: true,
  results: true,
} as const;

// The service checks both columns against the contract before they leave the API.
const mapSet = (
  row: Prisma.TrainingSetGetPayload<{ select: typeof setSelect }>,
): TrainingSetRecord => ({ ...row, items: row.items as unknown as TrainingItem[] });
const mapSession = (
  row: Prisma.TrainingSessionGetPayload<{ select: typeof sessionSelect }>,
): TrainingSessionRecord => ({
  ...row,
  items: row.items as unknown as TrainingItem[],
  results: row.results as unknown as TrainingResult[],
});

/** One athlete's saves run one after another, so the limits hold when requests arrive together. */
const lockAthlete = (tx: Prisma.TransactionClient, userId: string) =>
  tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`training:${userId}`}, 0))`;

export class PrismaTrainingRepository implements TrainingRepository {
  constructor(private readonly database: PrismaClient) {}

  async listSets(userId: string): Promise<TrainingSetRecord[]> {
    const rows = await this.database.trainingSet.findMany({
      where: { userId },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: setSelect,
    });
    return rows.map(mapSet);
  }

  async saveSet(userId: string, id: string, input: TrainingSetInput, limit: number) {
    return this.database.$transaction(async (tx) => {
      await lockAthlete(tx, userId);
      const existing = await tx.trainingSet.findUnique({ where: { id }, select: { userId: true } });
      if (existing && existing.userId !== userId) return "NOT_FOUND" as const;
      if (!existing && (await tx.trainingSet.count({ where: { userId } })) >= limit)
        return "LIMIT" as const;
      const { name, items, rounds, restSeconds } = input;
      const data = { name, items, rounds, restSeconds };
      return mapSet(
        existing
          ? await tx.trainingSet.update({ where: { id }, data, select: setSelect })
          : await tx.trainingSet.create({ data: { ...data, id, userId }, select: setSelect }),
      );
    });
  }

  async deleteSet(userId: string, id: string): Promise<boolean> {
    return (await this.database.trainingSet.deleteMany({ where: { id, userId } })).count === 1;
  }

  async listSessions(userId: string, after: TrainingSessionPosition | null, take: number) {
    const rows = await this.database.trainingSession.findMany({
      where: {
        userId,
        ...(after
          ? {
              OR: [
                { startedAt: { lt: after.startedAt } },
                { startedAt: after.startedAt, id: { lt: after.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ startedAt: "desc" }, { id: "desc" }],
      take,
      select: sessionSelect,
    });
    return rows.map(mapSession);
  }

  async saveSession(userId: string, input: TrainingSessionInput, keep: number) {
    return this.database.$transaction(async (tx) => {
      await lockAthlete(tx, userId);
      const { idempotencyKey, name, items, rounds, startedAt, endedAt, results } = input;
      const saved = await tx.trainingSession.upsert({
        where: { userId_idempotencyKey: { userId, idempotencyKey } },
        create: { userId, idempotencyKey, name, items, rounds, startedAt, endedAt, results },
        update: {},
        select: sessionSelect,
      });
      const old = await tx.trainingSession.findMany({
        where: { userId },
        orderBy: [{ startedAt: "desc" }, { id: "desc" }],
        skip: keep,
        select: { id: true },
      });
      if (old.length)
        await tx.trainingSession.deleteMany({ where: { id: { in: old.map(({ id }) => id) } } });
      return mapSession(saved);
    });
  }

  async deleteSession(userId: string, id: string): Promise<boolean> {
    return (await this.database.trainingSession.deleteMany({ where: { id, userId } })).count === 1;
  }
}
