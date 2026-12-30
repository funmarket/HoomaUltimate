import { lockTeamGame } from "./team-game-officiating-roster.js";
import type { PrismaClient } from "@hooma/database";
import type { TeamGameUnofficialCommand } from "@hooma/contracts/team-games";
import { TeamError } from "../domain/team-error.js";
import { readUnofficialResult } from "./team-game-unofficial-result.js";
import { enqueueTeamGameNotice } from "./team-game-notification-outbox.js";
import type {
  TeamGameLifecycleGame,
  TeamGameLifecycleRepository,
} from "../application/team-game-lifecycle.repository.js";

export class PrismaTeamGameLifecycleRepository implements TeamGameLifecycleRepository {
  constructor(private readonly db: PrismaClient) {}

  async unofficialState(gameId: string, actorId: string, now: Date) {
    return (await readUnofficialResult(this.db, gameId, actorId, now)).state;
  }

  saveUnofficial(gameId: string, actorId: string, now: Date, input: TeamGameUnofficialCommand) {
    return this.db.$transaction(async (tx) => {
      await lockTeamGame(tx, gameId);
      const { state, side } = await readUnofficialResult(tx, gameId, actorId, now);
      if (!side) throw new TeamError(403, "TEAM_COACH_REQUIRED", "A Coach of one side is required");
      if (!state.canPropose || state.revision !== input.revision)
        throw new TeamError(
          409,
          "TEAM_GAME_RESULT_CONFLICT",
          "The game or result proposal changed",
        );

      if (input.command === "CONFIRM") {
        if (!state.canConfirm)
          throw new TeamError(
            403,
            "TEAM_GAME_RESULT_OPPONENT_REQUIRED",
            "The opposing Coach must confirm",
          );
        await tx.teamGameUnofficialResult.update({ where: { gameId }, data: { confirmedAt: now } });
        await tx.teamGame.update({
          where: { id: gameId },
          data: { status: "COMPLETED" },
        });
      } else {
        const score = {
          homeScore: input.home,
          awayScore: input.away,
          proposedBySide: side,
          proposedByUserId: actorId,
          revision: input.revision + 1,
        };
        await tx.teamGameUnofficialResult.upsert({
          where: { gameId },
          create: { gameId, ...score },
          update: score,
        });
      }
      return (await readUnofficialResult(tx, gameId, actorId, now)).state;
    });
  }

  getGame(gameId: string): Promise<TeamGameLifecycleGame | null> {
    return this.db.teamGame.findUnique({
      where: { id: gameId },
      select: { id: true, status: true, homeTeamId: true, awayTeamId: true, scheduledAt: true },
    });
  }

  cancel(gameId: string, actorUserId: string, now: Date): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      await lockTeamGame(tx, gameId);
      const officiating = await tx.teamGameOfficiatingAgreement.findUnique({
        where: { gameId },
        select: { frozenRoster: true },
      });
      if (officiating?.frozenRoster) return false;
      // Guarded by status and kickoff so a concurrent confirmation or start cannot be overridden.
      const { count } = await tx.teamGame.updateMany({
        where: {
          id: gameId,
          status: { in: ["SCHEDULING", "CONFIRMED"] },
          OR: [{ scheduledAt: null }, { scheduledAt: { gt: now } }],
        },
        data: { status: "CANCELLED" },
      });
      if (!count) return false;
      await tx.teamGameScheduleProposal.updateMany({
        where: { gameId, status: "PENDING" },
        data: { status: "WITHDRAWN", respondedAt: now },
      });
      await tx.teamGameGuestInvite.updateMany({
        where: { gameId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: now },
      });
      await enqueueTeamGameNotice(tx, { type: "TEAM_GAME_CANCELLED", gameId, actorUserId });
      return true;
    });
  }
}
