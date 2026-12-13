import type { PrismaClient } from "@hooma/database";
import type { RefereeRosterPort } from "../application/referee-board.store.js";

/**
 * Read-only projection of a Team's active players, used to validate event attribution.
 * Teams owns membership; this reader never writes. Teams should own the public read when it is next reconciled.
 */
export class PrismaRefereeRosterReader implements RefereeRosterPort {
  constructor(private readonly db: PrismaClient) {}

  async activePlayerIds(teamId: string): Promise<ReadonlySet<string>> {
    const rows = await this.db.teamPlayer.findMany({
      where: { teamId, active: true, leftAt: null },
      select: { userId: true },
    });
    return new Set(rows.map((row) => row.userId));
  }
}
