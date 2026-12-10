import { createHash } from "node:crypto";
import {
  PITCH_SHARE_TARGET_NOTIFY_TOPIC,
  pitchShareTargetNotifySchema,
} from "@hooma/contracts/pitch";
import { activeGroupMemberPage, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

const PAGE_SIZE = 200;

/**
 * Tells the members of one group that a confirmed game was shared with it. Recipients are the
 * group's current members (never the sharer); the notice names only the group, so no booking,
 * venue, price, phone or payment detail reaches anyone who cannot already open the game card.
 * A page of recipients and the continuation to the next page commit atomically in the Outbox.
 */
export function createPitchShareTargetNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const payload = pitchShareTargetNotifySchema.parse(event.payload);
    await database.$transaction(async (tx) => {
      const target = await tx.pitchBookingShareTarget.findUnique({
        where: { id: payload.shareTargetId },
        select: { booking: { select: { status: true, confirmedAt: true, endsAt: true } } },
      });
      const booking = target?.booking;
      // A withdrawn share, a cancelled or finished game: nothing to announce.
      if (!booking || booking.status !== "ACTIVE" || !booking.confirmedAt) return;
      if (booking.endsAt <= new Date()) return;
      const candidates = await activeGroupMemberPage(tx, {
        targetType: payload.targetType,
        targetId: payload.targetId,
        excludeUserId: payload.actorUserId,
        afterUserId: payload.afterUserId,
        limit: PAGE_SIZE + 1,
      });
      const page = candidates.slice(0, PAGE_SIZE);
      if (page.length) {
        await tx.userNotification.createMany({
          data: page.map((recipientUserId) => ({
            recipientUserId,
            actorUserId: payload.actorUserId,
            type: "PITCH_GAME_SHARED" as const,
            contextType: payload.targetType,
            contextId: payload.targetId,
            dedupeKey: `pitch-game-shared:${payload.shareTargetId}:${recipientUserId}`,
            createdAt: new Date(payload.requestedAt),
          })),
          skipDuplicates: true,
        });
      }
      if (candidates.length > page.length) {
        const after = page.at(-1)!;
        const id = createHash("sha256")
          .update(JSON.stringify([payload.shareTargetId, after]))
          .digest("hex");
        await tx.outboxEvent.upsert({
          where: { id },
          create: {
            id,
            topic: PITCH_SHARE_TARGET_NOTIFY_TOPIC,
            aggregateType: "PitchBookingShareTarget",
            aggregateId: payload.shareTargetId,
            payload: { ...payload, afterUserId: after },
          },
          update: {},
        });
      }
    });
  };
}
