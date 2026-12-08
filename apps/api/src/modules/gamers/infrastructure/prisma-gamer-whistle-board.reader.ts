import type { PrismaClient } from "@hooma/database";

export class PrismaGamerWhistleBoardReader {
  constructor(private readonly db: PrismaClient) {}

  async eligiblePairs(userId: string, pairs: string[]) {
    const profileIds = new Set<string>();
    for (const pair of pairs) {
      const [, left, right] = pair.split(":");
      if (left && right) {
        profileIds.add(left);
        profileIds.add(right);
      }
    }
    const rows = await this.db.gamerProfile.findMany({
      where: {
        id: { in: [...profileIds] },
        openToChallenge: true,
        game: { status: "ACTIVE" },
        user: { identities: { has: "GAMER" } },
      },
      select: { id: true, userId: true, gameId: true, handle: true },
    });
    const profiles = new Map(rows.map((profile) => [profile.id, profile]));
    return pairs.flatMap((pair) => {
      const [gameId, left = "", right = "", extra] = pair.split(":");
      const a = profiles.get(left);
      const b = profiles.get(right);
      if (extra || !a || !b || a.id >= b.id || a.gameId !== gameId || b.gameId !== gameId)
        return [];
      const peer = a.userId === userId ? b : b.userId === userId ? a : null;
      return peer ? [{ pair, id: peer.id, handle: peer.handle }] : [];
    });
  }
}
