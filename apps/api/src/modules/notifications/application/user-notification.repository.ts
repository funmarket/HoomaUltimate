import type {
  NotificationListQuery,
  UserNotificationContextType,
  UserNotificationType,
} from "@hooma/contracts/notifications";
import type { ModerationNotificationType } from "@hooma/contracts/moderation-notification";
export type {
  UserNotificationContextType,
  UserNotificationType,
} from "@hooma/contracts/notifications";
export type { ModerationNotificationType } from "@hooma/contracts/moderation-notification";

export type NotificationListOptions = {
  readonly view?: NotificationListQuery["view"];
  readonly category?: NotificationListQuery["category"];
  readonly unreadOnly?: boolean;
  readonly before?: { readonly createdAt: Date; readonly id: string };
};

export type WhistleNotificationType = "DIRECT_USER_WHISTLE" | "RIDE_WHISTLE";

export type UserNotificationReadOutcome = "marked_read" | "already_read" | "not_found";

export type UserNotificationRecord = {
  id: string;
  recipientUserId: string;
  actorUserId: string | null;
  type: UserNotificationType;
  contextType: UserNotificationContextType;
  contextId: string;
  whistleId: string | null;
  sanctionId: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  readAt: Date | null;
};

export interface UserNotificationRepository {
  createModerationNotification(input: {
    recipientUserId: string;
    actorUserId: string;
    type: ModerationNotificationType;
    sanctionId: string;
    expiresAt: Date | null;
    createdAt: Date;
  }): Promise<UserNotificationRecord>;
  createPasswordRecoveryNotification(input: {
    recipientUserId: string;
    createdAt: Date;
    expiresAt: Date;
  }): Promise<UserNotificationRecord>;
  createPitchBookingNotification(input: {
    recipientUserId: string;
    actorUserId: string;
    bookingId: string;
    type: "PITCH_BOOKING_CREATED" | "PITCH_BOOKING_CANCELLED" | "PITCH_BOOKING_PAYMENT_CONFIRMED";
    createdAt: Date;
  }): Promise<UserNotificationRecord>;
  findActivePasswordRecoveryNotification(
    recipientUserId: string,
    notificationId: string,
    now: Date,
  ): Promise<UserNotificationRecord | null>;
  findForRecipient(
    recipientUserId: string,
    notificationId: string,
  ): Promise<UserNotificationRecord | null>;
  listForRecipient(
    recipientUserId: string,
    limit: number,
    options?: NotificationListOptions,
  ): Promise<UserNotificationRecord[]>;
  markAllOrdinaryRead(recipientUserId: string, view?: string): Promise<{ unreadCount: number }>;
  countUnreadForRecipient(recipientUserId: string, view?: string): Promise<number>;
  markRead(
    recipientUserId: string,
    notificationId: string,
    view?: string,
  ): Promise<UserNotificationReadOutcome>;
}
