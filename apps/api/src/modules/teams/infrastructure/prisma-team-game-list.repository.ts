import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  TeamGameListItem,
  TeamGameListRepository,
  TeamGameSpectatorCursor,
} from "../application/team-game-list.repository.js";

import type { TeamGameSpectatorSummary } from "@hooma/contracts";
import { publicTeamWhere } from "./public-team-visibility.js";

const publicGameWhere = (): Prisma.TeamGameWhereInput => ({
  kind: "CHALLENGE",
  challenge: { status: "ACCEPTED" },
  homeTeam: publicTeamWhere(),
  awayTeam: publicTeamWhere(),
});
const spectatorTeam = { id: true, name: true, badgeUrl: true, badgeMediaId: true } as const;
const spectatorSelect = {
  id: true,
  format: true,
  status: true,
  createdAt: true,
  scheduledAt: true,
  homeTeam: { select: spectatorTeam },
  awayTeam: { select: spectatorTeam },
  place: { select: { id: true, name: true, moderationStatus: true, archivedAt: true } },
  officialResults: {
    orderBy: { revision: "desc" },
    take: 1,
    select: { homeScore: true, awayScore: true },
  },
} satisfies Prisma.TeamGameSelect;

function project(
  row: Prisma.TeamGameGetPayload<{ select: typeof spectatorSelect }>,
): TeamGameSpectatorSummary {
  const team = ({ id, name, badgeUrl, badgeMediaId }: typeof row.homeTeam) => ({
    id,
    name,
    badgeUrl: badgeMediaId
      ? `/api/public/v1/teams/${encodeURIComponent(id)}/identity/badge/content`
      : badgeUrl,
  });
  const place = row.place;
  return {
    id: row.id,
    format: row.format,
    status: row.status,
    scheduledAt: row.status === "SCHEDULING" ? null : (row.scheduledAt?.toISOString() ?? null),
    homeTeam: team(row.homeTeam),
    awayTeam: team(row.awayTeam),
    place:
      place &&
      place.moderationStatus === "APPROVED" &&
      !place.archivedAt &&
      (row.status === "CONFIRMED" || row.status === "COMPLETED")
        ? { id: place.id, name: place.name }
        : null,
    officialScore: row.officialResults[0] ?? null,
  };
}

export class PrismaTeamGameListRepository implements TeamGameListRepository {
  constructor(private readonly db: PrismaClient) {}

  listForTeam(teamId: string, limit: number): Promise<TeamGameListItem[]> {
    return this.db.teamGame.findMany({
      where: { OR: [{ homeTeamId: teamId }, { awayTeamId: teamId }] },
      select: {
        id: true,
        kind: true,
        format: true,
        status: true,
        scheduledAt: true,
        endsAt: true,
        venueName: true,
        homeTeam: { select: { id: true, name: true } },
        awayTeam: { select: { id: true, name: true } },
      },
      orderBy: [{ scheduledAt: { sort: "desc", nulls: "first" } }, { createdAt: "desc" }],
      take: limit,
    });
  }

  async listForSpectator(cursor: TeamGameSpectatorCursor | null, limit: number) {
    const rows = await this.db.teamGame.findMany({
      where: {
        ...publicGameWhere(),
        ...(cursor
          ? {
              OR: [
                { createdAt: { lt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { lt: cursor.id } },
              ],
            }
          : {}),
      },
      select: spectatorSelect,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map((row) => ({ game: project(row), createdAt: row.createdAt }));
  }

  async getForSpectator(gameId: string) {
    const row = await this.db.teamGame.findFirst({
      where: { id: gameId, ...publicGameWhere() },
      select: spectatorSelect,
    });
    return row ? project(row) : null;
  }
}
