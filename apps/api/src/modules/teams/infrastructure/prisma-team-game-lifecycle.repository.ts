import { lockTeamGame } from "./team-game-officiating-roster.js";
import type { PrismaClient } from "@hooma/database";
import { enqueueTeamGameNotice } from "./team-game-notification-outbox.js";
import type {
  TeamGameLifecycleGame,
  TeamGameLifecycleRepository,
} from "../application/team-game-lifecycle.repository.js";

export class PrismaTeamGameLifecycleRepository implements TeamGameLifecycleRepository {
  constructor(private readonly db: PrismaClient) {}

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
