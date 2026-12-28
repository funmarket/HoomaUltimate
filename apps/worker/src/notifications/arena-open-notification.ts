import {
  ARENA_OPEN_NOTIFICATION_TOPIC,
  arenaOpenNotificationSchema,
} from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/** Tells an athlete who wants the challenge they posted, once for each of them. */
export function createArenaOpenNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    if (event.topic !== ARENA_OPEN_NOTIFICATION_TOPIC) {
      throw new Error("Unexpected Arena open challenge notification topic");
    }
    const { openChallengeId, takerUserId, occurredAt } = arenaOpenNotificationSchema.parse(
      event.payload,
    );
    const open = await database.arenaOpenChallenge.findFirst({
      where: { id: openChallengeId, closedAt: null, takers: { some: { userId: takerUserId } } },
      select: { userId: true },
    });
    if (!open) return; // Closed, or they stepped back, before its owner was told.
    const dedupeKey = `arena-open:${openChallengeId}:${takerUserId}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        dedupeKey,
        recipientUserId: open.userId,
        actorUserId: takerUserId,
        contextType: "ARENA",
        contextId: openChallengeId,
        type: "ARENA_OPEN_TAKEN",
        createdAt: new Date(occurredAt),
      },
      update: {},
    });
  };
}
