import { z } from "zod";
import {
  legacyNotificationInboxView,
  notificationActionHref,
  teamOfferNotificationTypes,
  notificationInboxViewSchema,
  type NotificationListQuery,
  type UserNotificationItem,
  type UserNotificationPage,
} from "@hooma/contracts/notifications";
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

function serialize(record: UserNotificationRecord): UserNotificationItem {
  return {
    id: record.id,
    recipientUserId: record.recipientUserId,
    actorUserId: record.actorUserId,
    type: record.type,
    contextType: record.contextType,
    ...(record.type === "DIRECT_USER_WHISTLE" ||
    record.type === "RIDE_WHISTLE" ||
    teamOfferNotificationTypes.some((type) => type === record.type)
      ? {}
      : { contextId: record.contextId }),
    actionHref: notificationActionHref(record.type, record.contextType, record.contextId),
    sanctionId: record.sanctionId,
    strikeNumber: strikeNumber(record.type),
    expiresAt: record.expiresAt ? record.expiresAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    readAt: record.readAt ? record.readAt.toISOString() : null,
  };
}

const cursorSchema = z.tuple([
  z.string().datetime(),
  z.string().min(1).max(128),
  notificationInboxViewSchema.optional(),
]);

function decodeCursor(cursor: string, view: string) {
  try {
    const [date, id, cursorView = legacyNotificationInboxView] = cursorSchema.parse(
      JSON.parse(Buffer.from(cursor, "base64url").toString("utf8")),
    );
    if (view === cursorView) return { createdAt: new Date(date), id };
  } catch {
    // Invalid encoding and cursors from another view share the invalid-cursor response.
  }
  throw new UserNotificationError(
    "USER_NOTIFICATION_INVALID_CURSOR",
    "Invalid notification cursor",
  );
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
    type: "PITCH_BOOKING_CREATED" | "PITCH_BOOKING_CANCELLED" | "PITCH_BOOKING_PAYMENT_CONFIRMED";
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

  async listForRecipient(
    recipientUserId: string,
    query: NotificationListQuery = {},
  ): Promise<UserNotificationPage> {
    const limit = 50;
    const view = query.view ?? legacyNotificationInboxView;
    const before = query.cursor ? decodeCursor(query.cursor, view) : undefined;
    const [rows, unreadCount] = await Promise.all([
      this.repository.listForRecipient(recipientUserId, limit + 1, {
        view,
        category: query.category,
        unreadOnly: query.unread === "true",
        ...(before ? { before } : {}),
      }),
      this.repository.countUnreadForRecipient(recipientUserId, view),
    ]);
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    const nextCursor =
      rows.length > limit && last
        ? Buffer.from(
            JSON.stringify([
              last.createdAt.toISOString(),
              last.id,
              ...(view === legacyNotificationInboxView ? [] : [view]),
            ]),
          ).toString("base64url")
        : undefined;
    return { unreadCount, items: items.map(serialize), ...(nextCursor ? { nextCursor } : {}) };
  }

  markAllRead(recipientUserId: string, view?: string) {
    return this.repository.markAllOrdinaryRead(recipientUserId, view);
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

  async markRead(recipientUserId: string, notificationId: string, view?: string) {
    const outcome = await this.repository.markRead(recipientUserId, notificationId, view);
    if (outcome === "not_found") {
      throw new UserNotificationError("USER_NOTIFICATION_NOT_FOUND", "Notification not found");
    }
    return { ok: true as const };
  }
}
