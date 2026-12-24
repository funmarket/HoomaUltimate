import type { Prisma, PrismaClient } from "@hooma/database";
import type { FootballFormatInput } from "@hooma/contracts";
import type { TeamReadinessFacts } from "../domain/team-challenge-readiness.js";
import type { TeamChallengeReadinessRepository } from "../application/team-challenge-readiness.repository.js";

/** Reads readiness facts through any Prisma client, so acceptance can reuse it inside its transaction. */
export async function loadTeamReadinessFacts(
  db: Prisma.TransactionClient,
  teamId: string,
  format: FootballFormatInput,
): Promise<TeamReadinessFacts> {
  const [players, lineup] = await Promise.all([
    db.teamPlayer.findMany({
      where: { teamId, leftAt: null, active: true },
      select: { id: true },
    }),
    db.teamLineup.findFirst({
      where: { teamId, published: true, active: true, matchFormat: format },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      select: {
        slots: {
          where: { isStarter: true },
          orderBy: { sortOrder: "asc" },
          select: { teamPlayerId: true },
        },
      },
    }),
  ]);
  return {
    activePlayerIds: players.map((player) => player.id),
    publishedStarters: lineup ? lineup.slots.map((slot) => slot.teamPlayerId) : null,
  };
}

export class PrismaTeamChallengeReadinessRepository implements TeamChallengeReadinessRepository {
  constructor(private readonly db: PrismaClient) {}

  readFacts(teamId: string, format: FootballFormatInput) {
    return loadTeamReadinessFacts(this.db, teamId, format);
  }
}
