import { whistleNotificationRequestedSchema } from "@hooma/contracts/whistle";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

export function createWhistleNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const parsed = whistleNotificationRequestedSchema.safeParse(event.payload);
    if (!parsed.success) throw new Error("Invalid Whistle notification intent");
    const payload = parsed.data;
    const type = payload.contextType === "RIDE" ? "RIDE_WHISTLE" : "DIRECT_USER_WHISTLE";
    await database.$transaction(async (tx) => {
      // Serialize delivery with cleanup. Missing or expired metadata cannot recreate a notice.
      const [active] = await tx.$queryRaw<Array<{ expiresAt: Date }>>(Prisma.sql`
        SELECT "expiresAt" FROM "WhistleMetadata"
        WHERE "id" = ${payload.whistleId}
          AND "authorUserId" = ${payload.actorUserId}
          AND "contextType"::text = ${payload.contextType}
          AND "contextId" = ${payload.contextId}
          AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
        FOR SHARE
      `);
      if (!active) return;
      await tx.userNotification.upsert({
        where: {
          recipientUserId_type_whistleId: {
            recipientUserId: payload.recipientUserId,
            type,
            whistleId: payload.whistleId,
          },
        },
        create: {
          ...payload,
          type,
          createdAt: new Date(payload.createdAt),
          expiresAt: active.expiresAt,
        },
        update: {},
      });
    });
  };
}
