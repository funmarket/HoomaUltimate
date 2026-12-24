import { eventReconfirmationReminderPayloadSchema } from "@hooma/contracts/events";
import type { PrismaClient } from "@hooma/database";
import { eventReconfirmOpensAt } from "@hooma/domain/events";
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
    const now = new Date();
    // Cancelled, reconfirmed, withdrawn, started, rescheduled out of the window, opted out, or the organiser: nothing to say.
    if (
      !rsvp ||
      !game ||
      rsvp.status !== "CONFIRMED" ||
      rsvp.reconfirmedAt ||
      game.type !== "PLAY" ||
      game.status !== "PUBLISHED" ||
      game.startsAt <= now ||
      // A game rescheduled later is outside the shared 24 h window again; the sweep re-queues it then.
      eventReconfirmOpensAt(game.startsAt) > now ||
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
