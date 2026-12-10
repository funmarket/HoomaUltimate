import { z } from "zod";
import type { NotificationListQuery } from "@hooma/contracts/notifications";
import { UserNotificationError } from "../domain/user-notification-error.js";
import { moderationNotificationType } from "@hooma/contracts/moderation-notification";
import type {
  UserNotificationRecord,
  UserNotificationRepository,
} from "./user-notification.repository.js";

export type ModerationSanctionNotificationInput = {
  recipientUserId: string;
  actorUserId: string;
  sanctionId: string;
  actionType:
    "YELLOW_CARD_WARNING" | "RED_CARD_BAN" | "TEMPORARY_BAN" | "READ_ONLY" | "ACCOUNT_DISABLED";
  strikeNumber: number | null;
  expiresAt: Date | null;
  createdAt: Date;
};

export type ModerationSanctionClearNotificationInput = {
  recipientUserId: string;
  actorUserId: string;
  sanctionId: string;
  clearedAt: Date;
};

function strikeNumber(type: UserNotificationRecord["type"]): number | null {
  if (type === "MODERATION_YELLOW_CARD") return 1;
  if (type === "MODERATION_SECOND_YELLOW_CARD") return 2;
  if (type === "MODERATION_RED_CARD_BAN") return 3;
  return null;
}

function actionHref(record: UserNotificationRecord): string | null {
  if (
    (record.type === "PITCH_BOOKING_CREATED" ||
      record.type === "PITCH_BOOKING_CANCELLED" ||
      record.type === "PITCH_BOOKING_PAYMENT_CONFIRMED" ||
      record.type === "PITCH_BOOKING_CONFIRMED" ||
      record.type === "PITCH_BOOKING_NO_SHOW") &&
    record.contextType === "PITCH_BOOKING" &&
    /^[A-Za-z0-9_-]+$/.test(record.contextId)
  ) {
    return `/pitch/bookings/${encodeURIComponent(record.contextId)}`;
  }
  if (record.type === "PITCH_GAME_SHARED" && /^[A-Za-z0-9_-]+$/.test(record.contextId)) {
    const id = encodeURIComponent(record.contextId);
    if (record.contextType === "COMMUNITY") return `/hooma/${id}`;
    if (record.contextType === "TEAM") return `/teams/${id}`;
    if (record.contextType === "ATHLETES") return `/athletes/${id}`;
  }
  if (
    record.type === "EVENT_CANCELLED_PITCH_BOOKING" &&
    record.contextType === "EVENT" &&
    /^[A-Za-z0-9_-]+$/.test(record.contextId)
  ) {
    return `/events/${encodeURIComponent(record.contextId)}`;
  }
  if (
    record.type === "PITCH_SLOT_AVAILABLE" &&
    record.contextType === "PITCH_AVAILABILITY" &&
    /^[A-Za-z0-9_-]+$/.test(record.contextId)
  ) {
    return `/pitch/${encodeURIComponent(record.contextId)}`;
  }
  return null;
}

function serialize(record: UserNotificationRecord) {
  return {
    id: record.id,
    recipientUserId: record.recipientUserId,
    actorUserId: record.actorUserId,
    type: record.type,
    contextType: record.contextType,
    ...(record.type === "DIRECT_USER_WHISTLE" || record.type === "RIDE_WHISTLE"
      ? {}
      : { contextId: record.contextId }),
    actionHref: actionHref(record),
    sanctionId: record.sanctionId,
    strikeNumber: strikeNumber(record.type),
    expiresAt: record.expiresAt ? record.expiresAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    readAt: record.readAt ? record.readAt.toISOString() : null,
  };
}

const cursorSchema = z.tuple([z.string().datetime(), z.string().min(1).max(128)]);

function decodeCursor(cursor: string) {
  try {
    const [date, id] = cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    return { createdAt: new Date(date), id };
  } catch {
    throw new UserNotificationError(
      "USER_NOTIFICATION_INVALID_CURSOR",
      "Invalid notification cursor",
    );
  }
}

export class UserNotificationService {
  constructor(private readonly repository: UserNotificationRepository) {}

  async notifyModerationSanction(input: ModerationSanctionNotificationInput): Promise<void> {
    await this.repository.createModerationNotification({
      recipientUserId: input.recipientUserId,
      actorUserId: input.actorUserId,
      type: moderationNotificationType(input.actionType, input.strikeNumber),
      sanctionId: input.sanctionId,
      expiresAt: input.expiresAt,
      createdAt: input.createdAt,
    });
  }

  async notifyModerationClear(input: ModerationSanctionClearNotificationInput): Promise<void> {
    await this.repository.createModerationNotification({
      recipientUserId: input.recipientUserId,
      actorUserId: input.actorUserId,
      type: "MODERATION_SANCTION_CLEARED",
      sanctionId: input.sanctionId,
      expiresAt: null,
      createdAt: input.clearedAt,
    });
  }

  async notifyPasswordRecovery(input: {
    recipientUserId: string;
    createdAt: Date;
    expiresAt: Date;
  }): Promise<void> {
    await this.repository.createPasswordRecoveryNotification(input);
  }

  async notifyPitchBooking(input: {
    recipientUserId: string;
    actorUserId: string;
    bookingId: string;
    type:
      | "PITCH_BOOKING_CREATED"
      | "PITCH_BOOKING_CANCELLED"
      | "PITCH_BOOKING_PAYMENT_CONFIRMED"
      | "PITCH_BOOKING_CONFIRMED"
      | "PITCH_BOOKING_NO_SHOW";
    createdAt: Date;
  }): Promise<void> {
    await this.repository.createPitchBookingNotification(input);
  }

  async requireActivePasswordRecoveryNotification(
    recipientUserId: string,
    notificationId: string,
    now: Date,
  ): Promise<void> {
    const found = await this.repository.findActivePasswordRecoveryNotification(
      recipientUserId,
      notificationId,
      now,
    );
    if (!found) {
      throw new UserNotificationError(
        "USER_NOTIFICATION_NOT_FOUND",
        "Password recovery notification not found",
      );
    }
  }

  async listForRecipient(recipientUserId: string, query: NotificationListQuery = {}) {
    const limit = 50;
    const before = query.cursor ? decodeCursor(query.cursor) : undefined;
    const [rows, unreadCount] = await Promise.all([
      this.repository.listForRecipient(recipientUserId, limit + 1, {
        category: query.category,
        unreadOnly: query.unread === "true",
        ...(before ? { before } : {}),
      }),
      this.repository.countUnreadForRecipient(recipientUserId),
    ]);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    const nextCursor =
      rows.length > limit && last
        ? Buffer.from(JSON.stringify([last.createdAt.toISOString(), last.id])).toString("base64url")
        : undefined;
    return { unreadCount, items: items.map(serialize), ...(nextCursor ? { nextCursor } : {}) };
  }

  markAllRead(recipientUserId: string) {
    return this.repository.markAllOrdinaryRead(recipientUserId);
  }

  async requireWhistleNotice(recipientUserId: string, notificationId: string) {
    const record = await this.repository.findForRecipient(recipientUserId, notificationId);
    if (record?.whistleId && record.actorUserId) {
      const contextType = record.contextType;
      if (
        (record.type === "DIRECT_USER_WHISTLE" && contextType === "USER_DIRECT") ||
        (record.type === "RIDE_WHISTLE" &&
          (contextType === "RIDE" || contextType === "RIDE_REQUEST_RESPONSE"))
      ) {
        return {
          actorUserId: record.actorUserId,
          whistleId: record.whistleId,
          contextType,
          contextId: record.contextId,
        };
      }
    }
    throw new UserNotificationError("USER_NOTIFICATION_NOT_FOUND", "Notification not found");
  }

  async markRead(recipientUserId: string, notificationId: string) {
    const outcome = await this.repository.markRead(recipientUserId, notificationId);
    if (outcome === "not_found") {
      throw new UserNotificationError("USER_NOTIFICATION_NOT_FOUND", "Notification not found");
    }
    return { ok: true as const };
  }
}
