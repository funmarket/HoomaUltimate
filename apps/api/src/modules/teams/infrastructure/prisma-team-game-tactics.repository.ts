import type { Prisma, PrismaClient } from "@hooma/database";
import type { TeamGameFormationInput, TeamGameSide } from "@hooma/contracts/team-games";
import type {
  TeamGameTacticsGame,
  TeamGameTacticsRepository,
} from "../application/team-game-tactics.repository.js";

const participantSelect = {
  id: true,
  side: true,
  teamId: true,
  source: true,
  removedAt: true,
  user: { select: { id: true, presentation: { select: { displayName: true, username: true } } } },
} satisfies Prisma.TeamGameParticipantSelect;

const formationSelect = {
  id: true,
  side: true,
  name: true,
  formation: true,
  matchFormat: true,
  published: true,
  isCurrent: true,
  updatedAt: true,
  slots: {
    orderBy: { sortOrder: "asc" },
    select: {
      participantId: true,
      position: true,
      x: true,
      y: true,
      isStarter: true,
      sortOrder: true,
    },
  },
  bench: { orderBy: { sortOrder: "asc" }, select: { participantId: true, sortOrder: true } },
} satisfies Prisma.TeamGameFormationSelect;

export class PrismaTeamGameTacticsRepository implements TeamGameTacticsRepository {
  constructor(private readonly db: PrismaClient) {}

  getGame(gameId: string): Promise<TeamGameTacticsGame | null> {
    return this.db.teamGame.findUnique({
      where: { id: gameId },
      select: {
        id: true,
        kind: true,
        format: true,
        status: true,
        homeTeamId: true,
        awayTeamId: true,
      },
    });
  }

  async readSides(gameId: string) {
    const [participants, formations] = await Promise.all([
      this.db.teamGameParticipant.findMany({
        where: { gameId, removedAt: null },
        orderBy: { selectedAt: "asc" },
        select: participantSelect,
      }),
      this.db.teamGameFormation.findMany({
        where: { gameId, isCurrent: true },
        select: formationSelect,
      }),
    ]);
    const side = (name: TeamGameSide) => ({
      participants: participants.filter((participant) => participant.side === name),
      formation: formations.find((formation) => formation.side === name) ?? null,
    });
    return { HOME: side("HOME"), AWAY: side("AWAY") };
  }

  async listSideParticipantIds(gameId: string, side: TeamGameSide) {
    const rows = await this.db.teamGameParticipant.findMany({
      where: { gameId, side, removedAt: null },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  saveFormation(input: {
    gameId: string;
    teamId: string;
    side: TeamGameSide;
    userId: string;
    formation: TeamGameFormationInput;
  }) {
    const { gameId, teamId, side, userId, formation } = input;
    const slots = formation.slots.map((slot, index) => ({
      participantId: slot.participantId ?? null,
      position: slot.position,
      x: slot.x,
      y: slot.y,
      isStarter: true,
      sortOrder: index,
    }));
    const bench = formation.bench.map((participantId, sortOrder) => ({ participantId, sortOrder }));
    const fields = {
      name: formation.name,
      formation: formation.formation,
      matchFormat: formation.matchFormat,
      published: formation.published,
    };
    return this.db.$transaction(async (tx) => {
      const current = await tx.teamGameFormation.findFirst({
        where: { gameId, side, isCurrent: true },
        select: { id: true, published: true },
      });
      // Same version semantics as the Team lineup: a draft is edited in place, a published
      // version is immutable history and a new current version is created for later edits.
      if (current && (!current.published || formation.published)) {
        await tx.teamGameFormationSlot.deleteMany({ where: { formationId: current.id } });
        await tx.teamGameFormationBench.deleteMany({ where: { formationId: current.id } });
        return tx.teamGameFormation.update({
          where: { id: current.id },
          data: { ...fields, slots: { create: slots }, bench: { create: bench } },
          select: formationSelect,
        });
      }
      if (current)
        await tx.teamGameFormation.update({
          where: { id: current.id },
          data: { isCurrent: false },
        });
      return tx.teamGameFormation.create({
        data: {
          gameId,
          teamId,
          side,
          createdByUserId: userId,
          ...fields,
          isCurrent: true,
          slots: { create: slots },
          bench: { create: bench },
        },
        select: formationSelect,
      });
    });
  }
}
