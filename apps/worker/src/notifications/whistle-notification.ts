import { whistleNotificationRequestedSchema } from "@hooma/contracts/whistle";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createWhistleNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const parsed = whistleNotificationRequestedSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid Whistle notification intent");
    const payload = parsed.data;
    const type = payload.contextType === "RIDE" ? "RIDE_WHISTLE" : "DIRECT_USER_WHISTLE";
    // Reuse the canonical recipient/type/Whistle key, preserving readAt on replay.
    await database.userNotification.upsert({
      where: {
        recipientUserId_type_whistleId: {
          recipientUserId: payload.recipientUserId,
          type,
          whistleId: payload.whistleId,
        },
      },
      create: { ...payload, type, createdAt: new Date(payload.createdAt) },
      update: {},
    });
  };
}
