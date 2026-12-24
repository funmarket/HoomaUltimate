import { teamGameCheckInReminderSchema } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import { matchdayCheckInOpensAt } from "@hooma/domain/matchday";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/** Delivers one "Check-in is open" notice, re-checking at delivery time that it is still wanted. */
export function createTeamGameCheckInReminderHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const parsed = teamGameCheckInReminderSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid Team game check-in reminder intent");
    const { gameId, userId } = parsed.data;
    const [game, participant, checkedIn] = await Promise.all([
      database.teamGame.findUnique({
        where: { id: gameId },
        select: { status: true, scheduledAt: true },
      }),
      database.teamGameParticipant.findUnique({
        where: { gameId_userId: { gameId, userId } },
        select: { removedAt: true },
      }),
      database.teamGameCheckIn.findUnique({
        where: { gameId_userId: { gameId, userId } },
        select: { id: true },
      }),
    ]);
    const now = new Date();
    // Cancelled, completed, rescheduled out of the window, started, removed from the squad or already in.
    if (
      game?.status !== "CONFIRMED" ||
      !game.scheduledAt ||
      game.scheduledAt <= now ||
      matchdayCheckInOpensAt(game.scheduledAt) > now ||
      !participant ||
      participant.removedAt ||
      checkedIn
    ) {
      return;
    }
    const dedupeKey = `team-game-check-in:${event.id}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        type: "TEAM_GAME_CHECK_IN_OPEN",
        recipientUserId: userId,
        contextType: "TEAM",
        contextId: gameId,
        dedupeKey,
      },
      update: {},
    });
  };
}
