import {
  TEAM_GAME_CHECK_IN_REMINDER_TOPIC,
  TEAM_GAME_NOTIFICATION_TOPIC,
  TEAM_ACTIVITY_NOTIFICATION_TOPIC,
  TEAM_OFFER_NOTIFICATION_TOPIC,
  TOURNAMENT_INVITATION_NOTIFICATION_TOPIC,
} from "@hooma/contracts/notifications";
import {
  WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
  whistleNotificationRequestedSchema,
} from "@hooma/contracts/whistle";
import {
  MODERATION_NOTIFICATION_REQUESTED_TOPIC,
  moderationNotificationRequestedSchema,
} from "@hooma/contracts/moderation-notification";
import {
  EVENT_CANCELLED_NOTIFY_TOPIC,
  EVENT_INVITATION_NOTIFY_TOPIC,
  EVENT_RECONFIRMATION_REMINDER_TOPIC,
  EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
} from "@hooma/contracts/events";
import {
  PITCH_APPLICATION_REVIEWED_TOPIC,
  PITCH_BOOKING_CANCELLED_TOPIC,
  PITCH_BOOKING_CONFIRMED_TOPIC,
  PITCH_BOOKING_CREATED_TOPIC,
  PITCH_BOOKING_NO_SHOW_TOPIC,
  PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
  PITCH_SHARE_TARGET_NOTIFY_TOPIC,
  PITCH_SLOT_RELEASED_TOPIC,
} from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";

const replayTopics = [
  WHISTLE_NOTIFICATION_REQUESTED_TOPIC,
  MODERATION_NOTIFICATION_REQUESTED_TOPIC,
];
const observedTopics = [
  ...replayTopics,
  TOURNAMENT_INVITATION_NOTIFICATION_TOPIC,
  TEAM_OFFER_NOTIFICATION_TOPIC,
  TEAM_GAME_NOTIFICATION_TOPIC,
  TEAM_ACTIVITY_NOTIFICATION_TOPIC,
  TEAM_GAME_CHECK_IN_REMINDER_TOPIC,
  PITCH_APPLICATION_REVIEWED_TOPIC,
  PITCH_BOOKING_CREATED_TOPIC,
  PITCH_BOOKING_CONFIRMED_TOPIC,
  PITCH_BOOKING_CANCELLED_TOPIC,
  PITCH_BOOKING_NO_SHOW_TOPIC,
  PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
  PITCH_SHARE_TARGET_NOTIFY_TOPIC,
  PITCH_SLOT_RELEASED_TOPIC,
  EVENT_RECONFIRMATION_REMINDER_TOPIC,
  EVENT_CANCELLED_NOTIFY_TOPIC,
  EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
  EVENT_INVITATION_NOTIFY_TOPIC,
];
const eventMetadata = { id: true, topic: true, attempts: true, createdAt: true } as const;
const diagnosticPageSize = 50;

export class PrismaNotificationDeliveryRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly audit: AuditWriter,
  ) {}

  async failures() {
    const events = await this.db.outboxEvent.findMany({
      where: { topic: { in: observedTopics }, status: "FAILED" },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      take: diagnosticPageSize,
      select: { ...eventMetadata, updatedAt: true },
    });
    return events.map((event) => ({
      ...event,
      replaySupported: replayTopics.some((topic) => topic === event.topic),
    }));
  }

  async status(now = new Date()) {
    const pending = { topic: { in: observedTopics }, status: "PENDING" } as const;
    const [oldestDue, retrying] = await Promise.all([
      this.db.outboxEvent.findFirst({
        where: { ...pending, availableAt: { lte: now } },
        orderBy: { availableAt: "asc" },
        select: { availableAt: true },
      }),
      this.db.outboxEvent.findMany({
        where: { ...pending, attempts: { gt: 0 } },
        orderBy: [{ availableAt: "asc" }, { id: "asc" }],
        take: diagnosticPageSize,
        select: { ...eventMetadata, availableAt: true },
      }),
    ]);
    return {
      checkedAt: now,
      oldestDueWaitMs: oldestDue ? now.getTime() - oldestDue.availableAt.getTime() : null,
      retrying,
    };
  }

  replay(eventId: string, actorUserId: string, now = new Date()) {
    return this.db.$transaction(async (tx) => {
      const event = await tx.outboxEvent.findFirst({
        where: { id: eventId, topic: { in: replayTopics }, status: "FAILED" },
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
