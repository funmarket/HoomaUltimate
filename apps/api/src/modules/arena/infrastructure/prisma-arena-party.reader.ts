import type { PrismaClient } from "@hooma/database";
import type { ArenaPartyReader } from "../application/arena-people.js";

export class PrismaArenaPartyReader implements ArenaPartyReader {
  constructor(private readonly database: PrismaClient) {}

  async readParties(userIds: readonly string[]) {
    const rows = await this.database.arenaEnrollment.findMany({
      where: { userId: { in: [...userIds] }, withdrawnAt: null },
      select: { userId: true, nickname: true, shownAt: true },
    });
    return rows.map(({ shownAt, ...row }) => ({ ...row, cardOpen: shownAt !== null }));
  }
}
