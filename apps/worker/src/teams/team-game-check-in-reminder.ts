import { createHash } from "node:crypto";
import { TEAM_GAME_CHECK_IN_REMINDER_TOPIC } from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import { MATCHDAY_CHECK_IN_OPEN_BEFORE_MS } from "@hooma/domain/matchday";

const PAGE_SIZE = 200;

/**
 * Queues one "check-in is open" reminder per active squad member who has not checked in, for
 * confirmed Team games whose kickoff is inside the shared check-in window. The Outbox event id is a
 * hash of game, player and kickoff: reruns, overlaps and downtime enqueue each reminder at most
 * once per schedule, and a rescheduled game gets a fresh one. Delivery re-checks the facts.
 */
export async function enqueueTeamGameCheckInReminders(
  database: PrismaClient,
  now = new Date(),
): Promise<{ readonly enqueued: number }> {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Team game check-in reminders require a valid instant");
  }
  const windowEnd = new Date(now.getTime() + MATCHDAY_CHECK_IN_OPEN_BEFORE_MS);
  let enqueued = 0;
  let cursor: string | undefined;
  for (;;) {
    const games = await database.teamGame.findMany({
      where: { status: "CONFIRMED", scheduledAt: { gt: now, lte: windowEnd } },
      select: { id: true, scheduledAt: true },
      orderBy: { id: "asc" },
      take: PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (games.length === 0) break;
    cursor = games[games.length - 1]!.id;
    for (const game of games) {
      if (!game.scheduledAt) continue;
      const [participants, checkIns] = await Promise.all([
        database.teamGameParticipant.findMany({
          where: { gameId: game.id, removedAt: null },
          select: { userId: true },
        }),
        database.teamGameCheckIn.findMany({
          where: { gameId: game.id },
          select: { userId: true },
        }),
      ]);
      const checkedIn = new Set(checkIns.map((row) => row.userId));
      const due = participants.filter((row) => !checkedIn.has(row.userId));
      if (due.length === 0) continue;
      const created = await database.outboxEvent.createMany({
        data: due.map((row) => ({
          id: createHash("sha256")
            .update(
              JSON.stringify([
                TEAM_GAME_CHECK_IN_REMINDER_TOPIC,
                game.id,
                row.userId,
                game.scheduledAt!.toISOString(),
              ]),
            )
            .digest("hex"),
          topic: TEAM_GAME_CHECK_IN_REMINDER_TOPIC,
          aggregateType: "TeamGame",
          aggregateId: game.id,
          payload: { gameId: game.id, userId: row.userId },
        })),
        skipDuplicates: true,
      });
      enqueued += created.count;
    }
    if (games.length < PAGE_SIZE) break;
  }
  return { enqueued };
}
