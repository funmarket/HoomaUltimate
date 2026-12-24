import { requireOpenTeamGame } from "./team-game-officiating-roster.js";
import type { FootballFormatInput } from "@hooma/contracts";
import type { Prisma, PrismaClient } from "@hooma/database";
import type { TeamGameFormationInput, TeamGameSide } from "@hooma/contracts/team-games";
import { enqueueTeamGameNotice } from "./team-game-notification-outbox.js";
import { gameFormationError } from "../domain/team-game-formation-policy.js";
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
  user: {
    select: {
      id: true,
      presentation: { select: { displayName: true, username: true, photoUrl: true } },
    },
  },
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

/** Read after the game row is locked, so a size change cannot slip in before the write. */
async function readGameFormat(tx: Prisma.TransactionClient, gameId: string) {
  const { format } = await tx.teamGame.findUniqueOrThrow({
    where: { id: gameId },
    select: { format: true },
  });
  return format;
}

/**
 * A lineup published for the old size must be published again, even if the size later returns.
 * The published version stays as history; its copy, players included, becomes the current draft.
 */
async function reopenPublishedFormations(tx: Prisma.TransactionClient, gameId: string) {
  const published = await tx.teamGameFormation.findMany({
    where: { gameId, isCurrent: true, published: true },
    select: { ...formationSelect, teamId: true, createdByUserId: true },
  });
  for (const version of published) {
    await tx.teamGameFormation.update({ where: { id: version.id }, data: { isCurrent: false } });
    await tx.teamGameFormation.create({
      data: {
        gameId,
        teamId: version.teamId,
        side: version.side,
        createdByUserId: version.createdByUserId,
        name: version.name,
        formation: version.formation,
        matchFormat: version.matchFormat,
        published: false,
        isCurrent: true,
        slots: { create: version.slots },
        bench: { create: version.bench },
      },
    });
  }
}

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

  changeFormat(gameId: string, format: FootballFormatInput): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      await requireOpenTeamGame(tx, gameId);
      if ((await readGameFormat(tx, gameId)) === format) return true;
      const officiating = await tx.teamGameOfficiatingAgreement.findUnique({
        where: { gameId },
        select: { frozenRoster: true },
      });
      if (officiating?.frozenRoster) return false;
      await tx.teamGame.update({ where: { id: gameId }, data: { format } });
      await reopenPublishedFormations(tx, gameId);
      return true;
    });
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
      await requireOpenTeamGame(tx, gameId);
      if ((await readGameFormat(tx, gameId)) !== formation.matchFormat)
        throw gameFormationError("FORMAT_MISMATCH");
      const current = await tx.teamGameFormation.findFirst({
        where: { gameId, side, isCurrent: true },
        select: { id: true, published: true },
      });
      // Starters already announced by the last published lineup, read before it is rewritten.
      const announced = new Set<string>();
      if (formation.published) {
        const last = await tx.teamGameFormation.findFirst({
          where: { gameId, side, published: true },
          orderBy: { updatedAt: "desc" },
          select: { slots: { select: { participantId: true } } },
        });
        for (const slot of last?.slots ?? [])
          if (slot.participantId) announced.add(slot.participantId);
      }
      // Same version semantics as the Team lineup: a draft is edited in place, a published
      // version is immutable history and a new current version is created for later edits.
      let saved;
      if (current && (!current.published || formation.published)) {
        await tx.teamGameFormationSlot.deleteMany({ where: { formationId: current.id } });
        await tx.teamGameFormationBench.deleteMany({ where: { formationId: current.id } });
        saved = await tx.teamGameFormation.update({
          where: { id: current.id },
          data: { ...fields, slots: { create: slots }, bench: { create: bench } },
          select: formationSelect,
        });
      } else {
        if (current)
          await tx.teamGameFormation.update({
            where: { id: current.id },
            data: { isCurrent: false },
          });
        saved = await tx.teamGameFormation.create({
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
      }
      if (formation.published) {
        // Only a player newly named a starter hears about it; the Worker re-checks delivery.
        const added = slots.flatMap((slot) =>
          slot.participantId && !announced.has(slot.participantId) ? [slot.participantId] : [],
        );
        const players = await tx.teamGameParticipant.findMany({
          where: { id: { in: added }, gameId, removedAt: null },
          select: { userId: true },
        });
        for (const player of players)
          await enqueueTeamGameNotice(tx, {
            type: "TEAM_GAME_FORMATION_STARTER",
            gameId,
            recipientUserId: player.userId,
            actorUserId: userId,
          });
      }
      return saved;
    });
  }
}
