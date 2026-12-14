import { requireOpenTeamGame } from "./team-game-officiating-roster.js";
import type { PrismaClient } from "@hooma/database";
import { enqueueTeamGameNotice } from "./team-game-notification-outbox.js";
import type { TeamGameSide } from "@hooma/contracts/team-games";
import type {
  SquadAddResult,
  SquadRemoveResult,
  TeamGameSquadGame,
  TeamGameSquadRepository,
} from "../application/team-game-squad.repository.js";

export class PrismaTeamGameSquadRepository implements TeamGameSquadRepository {
  constructor(private readonly db: PrismaClient) {}

  getGame(gameId: string): Promise<TeamGameSquadGame | null> {
    return this.db.teamGame.findUnique({
      where: { id: gameId },
      select: { id: true, status: true, homeTeamId: true, awayTeamId: true },
    });
  }

  addPlayer(input: {
    gameId: string;
    teamId: string;
    side: TeamGameSide;
    userId: string;
    selectedByUserId: string;
  }): Promise<SquadAddResult> {
    const { gameId, teamId, side, userId, selectedByUserId } = input;
    return this.db.$transaction(async (tx) => {
      await requireOpenTeamGame(tx, gameId);
      const player = await tx.teamPlayer.findUnique({
        where: { teamId_userId: { teamId, userId } },
        select: { id: true, active: true },
      });
      if (!player?.active) return "NOT_ACTIVE_PLAYER";
      const existing = await tx.teamGameParticipant.findUnique({
        where: { gameId_userId: { gameId, userId } },
        select: { id: true, side: true, removedAt: true },
      });
      if (existing) {
        if (existing.side !== side) return "ON_OTHER_SIDE";
        if (!existing.removedAt) return "ALREADY_IN_SQUAD";
        await tx.teamGameParticipant.update({
          where: { id: existing.id },
          data: { removedAt: null, selectedByUserId, selectedAt: new Date() },
        });
        await enqueueTeamGameNotice(tx, {
          type: "TEAM_GAME_SQUAD_SELECTED",
          gameId,
          recipientUserId: userId,
          actorUserId: selectedByUserId,
        });
        return "ADDED";
      }
      await tx.teamGameParticipant.create({
        data: {
          gameId,
          teamId,
          side,
          userId,
          teamPlayerId: player.id,
          source: "TEAM_PLAYER",
          selectedByUserId,
        },
      });
      await enqueueTeamGameNotice(tx, {
        type: "TEAM_GAME_SQUAD_SELECTED",
        gameId,
        recipientUserId: userId,
        actorUserId: selectedByUserId,
      });
      return "ADDED";
    });
  }

  removePlayer(input: {
    gameId: string;
    side: TeamGameSide;
    userId: string;
    removedByUserId: string;
  }): Promise<SquadRemoveResult> {
    const { gameId, side, userId, removedByUserId } = input;
    return this.db.$transaction(async (tx) => {
      await requireOpenTeamGame(tx, gameId);
      const participant = await tx.teamGameParticipant.findFirst({
        where: { gameId, side, userId, removedAt: null },
        select: { id: true },
      });
      if (!participant) return "NOT_IN_SQUAD";
      const starter = await tx.teamGameFormationSlot.findFirst({
        where: {
          participantId: participant.id,
          isStarter: true,
          formation: { gameId, side, isCurrent: true },
        },
        select: { id: true },
      });
      if (starter) return "IS_STARTER";
      await tx.teamGameFormationBench.deleteMany({
        where: { participantId: participant.id, formation: { gameId, side, isCurrent: true } },
      });
      await tx.teamGameParticipant.update({
        where: { id: participant.id },
        data: { removedAt: new Date() },
      });
      await enqueueTeamGameNotice(tx, {
        type: "TEAM_GAME_SQUAD_REMOVED",
        gameId,
        recipientUserId: userId,
        actorUserId: removedByUserId,
      });
      return "REMOVED";
    });
  }
}
