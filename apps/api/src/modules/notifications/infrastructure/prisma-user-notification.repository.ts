import {
  arenaContextNotificationTypes,
  venueBookingNotificationTypes,
  notificationTypesForView,
  teamContextNotificationTypes,
  tournamentInvitationNotificationTypes,
} from "@hooma/contracts/notifications";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  ModerationNotificationType,
  NotificationListOptions,
  UserNotificationType,
  UserNotificationContextType,
  UserNotificationReadOutcome,
  UserNotificationRecord,
  UserNotificationRepository,
} from "../application/user-notification.repository.js";

function parseNotificationContextType(value: string): UserNotificationContextType {
  const allowed: readonly string[] = [
    "COMMUNITY",
    "EVENT",
    "ATHLETES",
    "TEAM",
    "RIDE",
    "RIDE_REQUEST_RESPONSE",
    "ULTRAS",
    "USER_DIRECT",
    "PITCH_BOOKING",
    "VENUE_BOOKING",
    "VENUE_LISTING",
    "PITCH_AVAILABILITY",
    "PITCH_APPLICATION",
    "ARENA",
    "TOURNAMENT",
  ];
  if (allowed.includes(value)) return value as UserNotificationContextType;
  throw new Error(`Unsupported notification context type: ${value}`);
}

/**
 * The notification rows a recipient can actually receive. The bounded list page and the
 * recipient-wide unread total must agree on applicability, so both read this one predicate.
 */
function recipientNotificationWhere(
  recipientUserId: string,
  now = new Date(),
  view?: string,
): Prisma.UserNotificationWhereInput {
  return {
    recipientUserId,
    AND: [
      { type: { in: notificationTypesForView(view) } },
      {
        OR: [
          {
            contextType: {
              in: [
                "USER_DIRECT",
                "RIDE",
                "RIDE_REQUEST_RESPONSE",
                "PITCH_BOOKING",
                "VENUE_BOOKING",
                "VENUE_LISTING",
                "PITCH_AVAILABILITY",
                "PITCH_APPLICATION",
                "ARENA",
                "EVENT",
              ],
            },
          },
          { type: "PITCH_GAME_SHARED" },
          { contextType: "TEAM", type: { in: [...teamContextNotificationTypes] } },
          { contextType: "TOURNAMENT", type: { in: [...tournamentInvitationNotificationTypes] } },
        ],
      },
      {
        OR: [
          {
            type: {
              notIn: [
                "PASSWORD_RECOVERY",
                "DIRECT_USER_WHISTLE",
                "RIDE_WHISTLE",
                "VENUE_BOOKING_WHISTLE",
              ],
            },
          },
          { expiresAt: { gt: now } },
        ],
      },
    ],
  };
}

function toRecord(row: {
  id: string;
  recipientUserId: string;
  actorUserId: string | null;
  type: UserNotificationRecord["type"];
  contextType: UserNotificationContextType;
  contextId: string;
  whistleId: string | null;
  sanctionId: string | null;
  expiresAt: Date | null;
  createdAt: Date;
  readAt: Date | null;
}): UserNotificationRecord {
  return row;
}

export const categoryTypes = {
  whistle: ["DIRECT_USER_WHISTLE", "RIDE_WHISTLE"],
  rides: [
    "RIDE_RESPONSE_RECEIVED",
    "RIDE_DRIVER_SELECTED",
    "RIDE_RESPONSE_REJECTED",
    "RIDE_REQUEST_FULFILLED",
    "RIDE_REQUEST_CANCELLED",
    "RIDE_REQUEST_EXPIRED",
    "RIDE_OFFER_PARTICIPATION_CHANGED",
    "RIDE_TRIP_REQUESTED",
  ],
  bookings: [
    ...venueBookingNotificationTypes,
    "PITCH_BOOKING_CREATED",
    "PITCH_BOOKING_CANCELLED",
    "PITCH_BOOKING_PAYMENT_CONFIRMED",
    "PITCH_BOOKING_CONFIRMED",
    "PITCH_BOOKING_NO_SHOW",
    "EVENT_CANCELLED_PITCH_BOOKING",
    "PITCH_GAME_SHARED",
    "PITCH_SLOT_AVAILABLE",
    "PITCH_APPLICATION_APPROVED",
    "PITCH_APPLICATION_REJECTED",
    "PITCH_UPDATE_REJECTED",
  ],
  arena: [...arenaContextNotificationTypes],
  teams: [...teamContextNotificationTypes],
  games: [
    "EVENT_RECONFIRMATION_REMINDER",
    "EVENT_CANCELLED",
    "EVENT_WAITLIST_PROMOTED",
    "EVENT_INVITATION_RECEIVED",
  ],
  tournaments: [...tournamentInvitationNotificationTypes],
  moderation: [
    "MODERATION_YELLOW_CARD",
    "MODERATION_SECOND_YELLOW_CARD",
    "MODERATION_RED_CARD_BAN",
    "MODERATION_TEMPORARY_BAN",
    "MODERATION_READ_ONLY",
    "MODERATION_ACCOUNT_DISABLED",
    "MODERATION_SANCTION_CLEARED",
  ],
  security: ["PASSWORD_RECOVERY"],
} satisfies Record<NonNullable<NotificationListOptions["category"]>, UserNotificationType[]>;

export class PrismaUserNotificationRepository implements UserNotificationRepository {
  constructor(private readonly db: PrismaClient) {}

  async createModerationNotification(input: {
    recipientUserId: string;
    actorUserId: string;
    type: ModerationNotificationType;
    sanctionId: string;
    expiresAt: Date | null;
    createdAt: Date;
  }): Promise<UserNotificationRecord> {
    const notification = await this.db.userNotification.upsert({
      where: {
        recipientUserId_type_sanctionId: {
          recipientUserId: input.recipientUserId,
          type: input.type,
          sanctionId: input.sanctionId,
        },
      },
      create: {
        recipientUserId: input.recipientUserId,
        actorUserId: input.actorUserId,
        type: input.type,
        contextType: "USER_DIRECT",
        contextId: input.recipientUserId,
        sanctionId: input.sanctionId,
        expiresAt: input.expiresAt,
        createdAt: input.createdAt,
      },
      update: {},
    });
    return toRecord({
      ...notification,
      contextType: parseNotificationContextType(notification.contextType),
    });
  }

  async createPasswordRecoveryNotification(input: {
    recipientUserId: string;
    createdAt: Date;
    expiresAt: Date;
  }): Promise<UserNotificationRecord> {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw(Prisma.sql`
        SELECT "id"
        FROM "User"
        WHERE "id" = ${input.recipientUserId}
        FOR UPDATE
      `);

      const existing = await tx.userNotification.findFirst({
        where: {
          recipientUserId: input.recipientUserId,
          type: "PASSWORD_RECOVERY",
          readAt: null,
          expiresAt: { gt: input.createdAt },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      });
      if (existing) {
        return toRecord({
          ...existing,
          contextType: parseNotificationContextType(existing.contextType),
        });
      }

      const notification = await tx.userNotification.create({
        data: {
          recipientUserId: input.recipientUserId,
          actorUserId: null,
          type: "PASSWORD_RECOVERY",
          contextType: "USER_DIRECT",
          contextId: input.recipientUserId,
          expiresAt: input.expiresAt,
          createdAt: input.createdAt,
        },
      });
      return toRecord({
        ...notification,
        contextType: parseNotificationContextType(notification.contextType),
      });
    });
  }

  async createPitchBookingNotification(input: {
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
  }): Promise<UserNotificationRecord> {
    const notification = await this.db.userNotification.create({
      data: {
        recipientUserId: input.recipientUserId,
        actorUserId: input.actorUserId,
        type: input.type,
        contextType: "PITCH_BOOKING",
        contextId: input.bookingId,
        createdAt: input.createdAt,
      },
    });
    return toRecord({
      ...notification,
      contextType: parseNotificationContextType(notification.contextType),
    });
  }

  async findActivePasswordRecoveryNotification(
    recipientUserId: string,
    notificationId: string,
    now: Date,
  ): Promise<UserNotificationRecord | null> {
    const notification = await this.db.userNotification.findFirst({
      where: {
        id: notificationId,
        recipientUserId,
        type: "PASSWORD_RECOVERY",
        expiresAt: { gt: now },
      },
    });
    if (!notification) return null;
    return toRecord({
      ...notification,
      contextType: parseNotificationContextType(notification.contextType),
    });
  }

  async findForRecipient(
    recipientUserId: string,
    notificationId: string,
  ): Promise<UserNotificationRecord | null> {
    const row = await this.db.userNotification.findFirst({
      where: { ...recipientNotificationWhere(recipientUserId), id: notificationId },
    });
    return row
      ? toRecord({ ...row, contextType: parseNotificationContextType(row.contextType) })
      : null;
  }

  async listForRecipient(
    recipientUserId: string,
    limit: number,
    { category, unreadOnly, before, view }: NotificationListOptions = {},
  ): Promise<UserNotificationRecord[]> {
    const rows = await this.db.userNotification.findMany({
      where: {
        ...recipientNotificationWhere(recipientUserId, new Date(), view),
        ...(category ? { type: { in: categoryTypes[category] } } : {}),
        ...(unreadOnly ? { readAt: null } : {}),
        ...(before
          ? {
              OR: [
                { createdAt: { lt: before.createdAt } },
                { createdAt: before.createdAt, id: { lt: before.id } },
              ],
            }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
    });
    return rows.map((row) =>
      toRecord({
        ...row,
        contextType: parseNotificationContextType(row.contextType),
      }),
    );
  }

  countUnreadWhistleNotices(
    recipientUserId: string,
    contexts: Array<{
      contextType: "USER_DIRECT" | "RIDE" | "RIDE_REQUEST_RESPONSE";
      contextId: string;
    }>,
  ) {
    if (!contexts.length) return Promise.resolve([]);
    return this.db.userNotification.groupBy({
      by: ["contextType", "contextId"],
      where: {
        ...recipientNotificationWhere(recipientUserId),
        readAt: null,
        type: { in: ["DIRECT_USER_WHISTLE", "RIDE_WHISTLE"] },
        OR: contexts,
      },
      _count: { _all: true },
    });
  }

  async countUnreadForRecipient(recipientUserId: string, view?: string): Promise<number> {
    return this.db.userNotification.count({
      where: { ...recipientNotificationWhere(recipientUserId, new Date(), view), readAt: null },
    });
  }

  async markAllOrdinaryRead(
    recipientUserId: string,
    view?: string,
  ): Promise<{ unreadCount: number }> {
    // PostgreSQL uses one MVCC snapshot for the update and count, including when
    // an Outbox delivery arrives with an older source timestamp.
    return this.db.$transaction(
      async (tx) => {
        const [clock] = await tx.$queryRaw<
          Array<{ cutoff: Date }>
        >`SELECT transaction_timestamp() AS cutoff`;
        if (!clock) throw new Error("Notification read cutoff unavailable");
        const { cutoff } = clock;
        const eligible = recipientNotificationWhere(recipientUserId, cutoff, view);
        await tx.userNotification.updateMany({
          where: {
            ...eligible,
            readAt: null,
            type: { not: "PASSWORD_RECOVERY" },
            createdAt: { lte: cutoff },
          },
          data: { readAt: cutoff },
        });
        const unreadCount = await tx.userNotification.count({
          where: { ...eligible, readAt: null },
        });
        return { unreadCount };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  async markRead(
    recipientUserId: string,
    notificationId: string,
    view?: string,
  ): Promise<UserNotificationReadOutcome> {
    // Apply the inbox visibility predicate at the write, including recovery expiry.
    // A repeated read preserves its original timestamp; inaccessible IDs share one outcome.
    const where = {
      ...recipientNotificationWhere(recipientUserId, new Date(), view),
      id: notificationId,
    };
    const updated = await this.db.userNotification.updateMany({
      where: { ...where, readAt: null },
      data: { readAt: new Date() },
    });
    if (updated.count > 0) return "marked_read";
    const existing = await this.db.userNotification.findFirst({
      where: {
        ...recipientNotificationWhere(recipientUserId, new Date(), view),
        id: notificationId,
      },
      select: { id: true },
    });
    return existing ? "already_read" : "not_found";
  }
}
