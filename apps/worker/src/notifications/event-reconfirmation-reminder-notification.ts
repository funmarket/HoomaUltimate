import { eventReconfirmationReminderPayloadSchema } from "@hooma/contracts/events";
import type { PrismaClient } from "@hooma/database";
import type { OutboxHandler } from "../outbox/outbox.runner.js";

/** Delivers one "Still coming?" notice, re-checking at delivery time that it is still wanted. */
export function createEventReconfirmationReminderHandler(database: PrismaClient): OutboxHandler {
  return async (event) => {
    const { eventId, userId } = eventReconfirmationReminderPayloadSchema.parse(event.payload);
    const rsvp = await database.eventRsvp.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: {
        status: true,
        reconfirmedAt: true,
        event: {
          select: {
            type: true,
            status: true,
            startsAt: true,
            createdByUserId: true,
            playDetails: { select: { reconfirmationEnabled: true } },
          },
        },
      },
    });
    const game = rsvp?.event;
    // Cancelled, reconfirmed, withdrawn, already started, opted out, or the organiser: nothing to say.
    if (
      !rsvp ||
      !game ||
      rsvp.status !== "CONFIRMED" ||
      rsvp.reconfirmedAt ||
      game.type !== "PLAY" ||
      game.status !== "PUBLISHED" ||
      game.startsAt <= new Date() ||
      game.createdByUserId === userId ||
      !game.playDetails?.reconfirmationEnabled
    ) {
      return;
    }
    const dedupeKey = `event-reconfirmation-reminder:${eventId}:${userId}`;
    await database.userNotification.upsert({
      where: { dedupeKey },
      create: {
        recipientUserId: userId,
        actorUserId: game.createdByUserId,
        type: "EVENT_RECONFIRMATION_REMINDER",
        contextType: "EVENT",
        contextId: eventId,
        dedupeKey,
      },
      update: {},
    });
  };
}
