import type { PrismaClient } from "@hooma/database";

export async function expireDueFundraisers(
  database: PrismaClient,
  now = new Date(),
): Promise<number> {
  const result = await database.fundraiser.updateMany({
    where: { status: "ACTIVE", deadline: { lte: now } },
    data: { status: "EXPIRED", updatedAt: now },
  });
  return result.count;
}
