import {
  ARENA_CHALLENGE_NOTIFICATION_TOPIC,
  arenaChallengeNotificationSchema,
} from "@hooma/contracts/notifications";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/** Delivers participant-only Arena notices through the existing Outbox and inbox. */
export function createArenaChallengeNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    if (event.topic !== ARENA_CHALLENGE_NOTIFICATION_TOPIC) {
      throw new Error("Unexpected Arena challenge notification topic");
    }
    const parsed = arenaChallengeNotificationSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid Arena challenge notification intent");
    const payload = parsed.data;
    await database.$transaction(async (tx) => {
      const challenge = await tx.arenaChallenge.findFirst({
        where: {
          id: payload.challengeId,
          OR: [
            { challengerUserId: payload.recipientUserId },
            { challengedUserId: payload.recipientUserId },
          ],
        },
        select: { challengerUserId: true, challengedUserId: true },
      });
      if (!challenge) return; // Deleted challenge/account: discard the now-undeliverable intent.
      if (
        payload.actorUserId &&
        ![challenge.challengerUserId, challenge.challengedUserId].includes(payload.actorUserId)
      )
        return;
      await tx.userNotification.upsert({
        where: { dedupeKey: `arena:${event.id}` },
        create: {
          dedupeKey: `arena:${event.id}`,
          recipientUserId: payload.recipientUserId,
          actorUserId: payload.actorUserId,
          contextType: "ARENA",
          contextId: payload.challengeId,
          type: payload.type,
          createdAt: new Date(payload.occurredAt),
        },
        update: {},
      });
    });
  };
}
