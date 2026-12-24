import {
  moderationNotificationRequestedSchema,
  MODERATION_NOTIFICATION_REQUESTED_TOPIC,
} from "@hooma/contracts/moderation-notification";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export { MODERATION_NOTIFICATION_REQUESTED_TOPIC };

export function createModerationNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const parsed = moderationNotificationRequestedSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid moderation notification intent");
    const payload = parsed.data;
    await database.userNotification.upsert({
      where: {
        recipientUserId_type_sanctionId: {
          recipientUserId: payload.recipientUserId,
          type: payload.type,
          sanctionId: payload.sanctionId,
        },
      },
      create: {
        recipientUserId: payload.recipientUserId,
        actorUserId: payload.actorUserId,
        type: payload.type,
        contextType: "USER_DIRECT",
        contextId: payload.recipientUserId,
        sanctionId: payload.sanctionId,
        expiresAt: payload.expiresAt ? new Date(payload.expiresAt) : null,
        createdAt: new Date(payload.createdAt),
      },
      update: {},
    });
  };
}
