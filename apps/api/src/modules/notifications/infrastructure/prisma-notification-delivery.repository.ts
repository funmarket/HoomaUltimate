import {
  WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
  whistleNotificationRequestedSchema,
} from "@hooma/contracts/whistle";
import {
  MODERATION_NOTIFICATION_REQUESTED_TOPIC,
  moderationNotificationRequestedSchema,
} from "@hooma/contracts/moderation-notification";
import type { PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";

const ownedTopics = [WHISTLE_NOTIFICATION_REQUESTED_TOPIC, MODERATION_NOTIFICATION_REQUESTED_TOPIC];

export class PrismaNotificationDeliveryRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly audit: AuditWriter,
  ) {}

  failures() {
    return this.db.outboxEvent.findMany({
      where: { topic: { in: ownedTopics }, status: "FAILED" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: 50,
      select: { id: true, topic: true, attempts: true, createdAt: true, updatedAt: true },
    });
  }

  replay(eventId: string, actorUserId: string, now = new Date()) {
    return this.db.$transaction(async (tx) => {
      const event = await tx.outboxEvent.findFirst({
        where: { id: eventId, topic: { in: ownedTopics }, status: "FAILED" },
        select: { topic: true, payload: true },
      });
      if (!event) return false;
      if (event.topic === WHISTLE_NOTIFICATION_REQUESTED_TOPIC) {
        const parsed = whistleNotificationRequestedSchema.safeParse(event.payload);
        if (!parsed.success) return false;
        const payload = parsed.data;
        const active = await tx.whistleMetadata.count({
          where: {
            id: payload.whistleId,
            authorUserId: payload.actorUserId,
            contextType: payload.contextType,
            contextId: payload.contextId,
            expiresAt: { gt: now },
          },
        });
        if (!active) return false;
      } else {
        const parsed = moderationNotificationRequestedSchema.safeParse(event.payload);
        if (
          !parsed.success ||
          !(await tx.userSanction.count({
            where: { id: parsed.data.sanctionId, targetUserId: parsed.data.recipientUserId },
          }))
        )
          return false;
      }
      const changed = await tx.outboxEvent.updateMany({
        where: { id: eventId, status: "FAILED" },
        data: {
          status: "PENDING",
          attempts: 0,
          availableAt: now,
          claimedAt: null,
          lastError: null,
        },
      });
      if (!changed.count) return false;
      await this.audit.writeInTransaction(
        {
          actorUserId,
          action: "NOTIFICATION_DELIVERY_REPLAY_REQUESTED",
          entityType: "OutboxEvent",
          entityId: eventId,
          metadata: { topic: event.topic },
        },
        tx,
      );
      return true;
    });
  }
}
