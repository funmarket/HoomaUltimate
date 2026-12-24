import { createHash } from "node:crypto";
import { EVENT_RECONFIRMATION_REMINDER_TOPIC } from "@hooma/contracts/events";
import type { PrismaClient } from "@hooma/database";
import { EVENT_RECONFIRM_OPENS_BEFORE_MS } from "@hooma/domain/events";

const PAGE_SIZE = 500;

/**
 * Finds confirmed players who are due a reconfirmation reminder (an opted-in Play game inside the
 * shared 24-hour window) and hands each one to the Notifications Outbox. The Outbox event id is a
 * hash of game, player and kickoff, so reruns, overlaps and downtime enqueue each reminder at most
 * once per schedule, while a rescheduled game gets a fresh event (an earlier one dropped at delivery
 * must not block it). The notification's own dedupe key still caps a player at one reminder per game.
 */
export async function enqueueEventReconfirmationReminders(
  database: PrismaClient,
  now = new Date(),
): Promise<{ readonly enqueued: number }> {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Reconfirmation reminders require a valid instant");
  }
  const windowEnd = new Date(now.getTime() + EVENT_RECONFIRM_OPENS_BEFORE_MS);
  let enqueued = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await database.eventRsvp.findMany({
      where: {
        status: "CONFIRMED",
        reconfirmedAt: null,
        event: {
          type: "PLAY",
          status: "PUBLISHED",
          startsAt: { gt: now, lte: windowEnd },
          playDetails: { reconfirmationEnabled: true },
        },
      },
      select: {
        id: true,
        eventId: true,
        userId: true,
        event: { select: { createdByUserId: true, startsAt: true } },
      },
      orderBy: { id: "asc" },
      take: PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (page.length === 0) break;
    cursor = page[page.length - 1]!.id;
    const created = await database.outboxEvent.createMany({
      data: page
        .filter((rsvp) => rsvp.userId !== rsvp.event.createdByUserId)
        .map((rsvp) => ({
          id: createHash("sha256")
            .update(
              JSON.stringify([
                EVENT_RECONFIRMATION_REMINDER_TOPIC,
                rsvp.eventId,
                rsvp.userId,
                rsvp.event.startsAt.toISOString(),
              ]),
            )
            .digest("hex"),
          topic: EVENT_RECONFIRMATION_REMINDER_TOPIC,
          aggregateType: "Event",
          aggregateId: rsvp.eventId,
          payload: { eventId: rsvp.eventId, userId: rsvp.userId },
        })),
      skipDuplicates: true,
    });
    enqueued += created.count;
    if (page.length < PAGE_SIZE) break;
  }
  return { enqueued };
}
