import {
  ARENA_LIVE_NOTIFICATION_TOPIC,
  arenaLiveNotificationSchema,
} from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

const BATCH = 500;

/** One inbox notice per member of the challenge's Arena sport, written in bounded batches. */
export function createArenaLiveNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    if (event.topic !== ARENA_LIVE_NOTIFICATION_TOPIC) {
      throw new Error("Unexpected Arena live notification topic");
    }
    const { challengeId } = arenaLiveNotificationSchema.parse(event.payload);
    const challenge = await database.arenaChallenge.findFirst({
      where: { id: challengeId, visibility: "PUBLIC", status: "ACCEPTED" },
      select: { sport: true, streams: { select: { userId: true }, orderBy: { liveAt: "asc" } } },
    });
    if (!challenge) return; // Hidden, decided or deleted before anyone was told.
    const first = challenge.streams[0]?.userId;
    let after: string | undefined;
    for (;;) {
      const members = await database.arenaEnrollment.findMany({
        where: {
          withdrawnAt: null,
          sports: { some: { sport: challenge.sport } },
          userId: { ...(first && { not: first }), ...(after && { gt: after }) },
        },
        orderBy: { userId: "asc" },
        take: BATCH,
        select: { userId: true },
      });
      if (!members.length) return;
      await database.userNotification.createMany({
        data: members.map(({ userId }) => ({
          dedupeKey: `arena-live:${challengeId}:${userId}`,
          recipientUserId: userId,
          contextType: "ARENA" as const,
          contextId: challengeId,
          type: "ARENA_CHALLENGE_LIVE" as const,
        })),
        skipDuplicates: true,
      });
      after = members.at(-1)!.userId;
    }
  };
}
