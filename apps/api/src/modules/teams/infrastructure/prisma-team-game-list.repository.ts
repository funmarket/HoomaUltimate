import type { PrismaClient } from "@hooma/database";
import type {
  TeamGameListItem,
  TeamGameListRepository,
} from "../application/team-game-list.repository.js";

export class PrismaTeamGameListRepository implements TeamGameListRepository {
  constructor(private readonly db: PrismaClient) {}

  async listForTeam(teamId: string, limit: number): Promise<TeamGameListItem[]> {
    const games = await this.db.teamGame.findMany({
      where: { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
      select: {
        id: true,
        kind: true,
        format: true,
        status: true,
        unofficialResult: { select: { confirmedAt: true, homeScore: true, awayScore: true } },
        scheduledAt: true,
        endsAt: true,
        venueName: true,
        address: true,
        place: { select: { name: true } },
        homeTeam: { select: { id: true, name: true } },
        awayTeam: { select: { id: true, name: true } },
      },
      orderBy: [{ scheduledAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      take: limit,
    });
    return games.map(({ unofficialResult, ...game }) => ({
      ...game,
      ...(game.status === "COMPLETED" && unofficialResult?.confirmedAt
        ? {
            unofficialScore: { home: unofficialResult.homeScore, away: unofficialResult.awayScore },
          }
        : {}),
    }));
  }
}
