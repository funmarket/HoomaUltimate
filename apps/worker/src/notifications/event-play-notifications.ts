import {
  eventCancelledNotifyPayloadSchema,
  eventInvitationNotifyPayloadSchema,
  eventWaitlistPromotedNotifyPayloadSchema,
} from "@hooma/contracts/events";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/*
 * Delivery of the Play game notices. Events owns the triggers (an Outbox row written in the
 * same transaction as the change); this only re-checks, at delivery time, that the notice is
 * still true, then upserts the shared UserNotification. These are essential game notices: they
 * are not tied to the optional reconfirmation-reminder setting.
 */

/**
 * A delayed row from an older episode must not notify once a newer episode for the same player
 * and game exists: the newer row describes the current state and announces it itself.
 */
async function hasNewerEpisode(
  database: PrismaClient,
  event: Parameters<OutboxHandler>[0],
  eventId: string,
  userId: string,
) {
  const own = await database.outboxEvent.findUnique({
    where: { id: event.id },
    select: { createdAt: true },
  });
  if (!own) return false;
  return (
    (await database.outboxEvent.count({
      where: {
        topic: event.topic,
        aggregateId: eventId,
        createdAt: { gt: own.createdAt },
        payload: { path: ["userId"], equals: userId },
      },
    })) > 0
  );
}

/** Tells every joined player once that the organiser cancelled a Play game. */
export function createEventCancelledNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const { eventId } = eventCancelledNotifyPayloadSchema.parse(event.payload);
    const game = await database.event.findUnique({
      where: { id: eventId },
      select: { type: true, status: true, createdByUserId: true },
    });
    // Watch events have no historical page to open, so only Play games are announced.
    if (!game || game.type !== "PLAY" || game.status !== "CANCELLED") return;
    const rsvps = await database.eventRsvp.findMany({
      where: { eventId, status: { in: ["CONFIRMED", "WAITLISTED"] } },
      select: { userId: true },
    });
    for (const { userId } of rsvps) {
      if (userId === game.createdByUserId) continue;
      const dedupeKey = `event-cancelled:${eventId}:${userId}`;
      await database.userNotification.upsert({
        where: { dedupeKey },
        create: {
          recipientUserId: userId,
          actorUserId: game.createdByUserId,
          type: "EVENT_CANCELLED",
          contextType: "EVENT",
          contextId: eventId,
          dedupeKey,
        },
        update: {},
      });
    }
  };
}

/**
 * Tells a promoted player they now have a place. The Outbox row id identifies the promotion
 * episode: a retry of the same row cannot repeat the notice, while a player who leaves and is
 * promoted again later is told again.
 */
export function createEventWaitlistPromotedNotificationHandler(
  database: PrismaClient,
): OutboxHandler {
  return async (event) => {
    const { eventId, userId } = eventWaitlistPromotedNotifyPayloadSchema.parse(event.payload);
    const rsvp = await database.eventRsvp.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { status: true, event: { select: { status: true, createdByUserId: true } } },
    });
    if (!rsvp || rsvp.status !== "CONFIRMED" || rsvp.event.status !== "PUBLISHED") return;
    if (await hasNewerEpisode(database, event, eventId, userId)) return;
    const dedupeKey = `event-waitlist-promoted:${event.id}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        recipientUserId: userId,
        actorUserId: rsvp.event.createdByUserId,
        type: "EVENT_WAITLIST_PROMOTED",
        contextType: "EVENT",
        contextId: eventId,
        dedupeKey,
      },
      update: {},
    });
  };
}

/** Tells a player they were invited. A re-opened invitation is a new Outbox row, so it is announced again. */
export function createEventInvitationNotificationHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const { eventId, userId, invitedByUserId } = eventInvitationNotifyPayloadSchema.parse(
      event.payload,
    );
    const invite = await database.eventPlayerInvite.findUnique({
      where: { eventId_targetUserId: { eventId, targetUserId: userId } },
      select: { status: true, event: { select: { status: true } } },
    });
    if (!invite || invite.status !== "PENDING" || invite.event.status !== "PUBLISHED") return;
    if (await hasNewerEpisode(database, event, eventId, userId)) return;
    const dedupeKey = `event-invitation:${event.id}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        recipientUserId: userId,
        actorUserId: invitedByUserId,
        type: "EVENT_INVITATION_RECEIVED",
        contextType: "EVENT",
        contextId: eventId,
        dedupeKey,
      },
      update: {},
    });
  };
}
