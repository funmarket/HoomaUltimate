import type { AthletesSport } from "@hooma/contracts/athletes";
import type { PrismaClient } from "@hooma/database";
import type { ArenaPublicReader } from "../application/arena-public.reader.js";
import { decodeCursor, encodeCursor } from "./arena-cursor.js";

export class PrismaArenaPublicReader implements ArenaPublicReader {
  constructor(private readonly database: PrismaClient) {}

  async listAthletes({ sport, cursor, limit }: Parameters<ArenaPublicReader["listAthletes"]>[0]) {
    const after = cursor ? decodeCursor(cursor) : null;
    if (cursor && !after) return { rows: [], nextCursor: null };
    const found = await this.database.arenaEnrollment.findMany({
      where: {
        withdrawnAt: null,
        shownAt: { not: null },
        ...(sport && { sports: { some: { sport } } }),
        ...(after && {
          OR: [{ shownAt: { lt: after.at } }, { shownAt: after.at, id: { lt: after.id } }],
        }),
      },
      orderBy: [{ shownAt: "desc" }, { id: "desc" }],
      take: limit + 1,
      select: {
        id: true,
        userId: true,
        nickname: true,
        shownAt: true,
        sports: { select: { sport: true }, orderBy: { sport: "asc" } },
      },
    });
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      rows: page.map((row) => ({
        userId: row.userId,
        nickname: row.nickname,
        sports: row.sports.map((one) => one.sport as AthletesSport),
      })),
      nextCursor:
        found.length > limit && last?.shownAt ? encodeCursor(last.shownAt, last.id) : null,
    };
  }
}
