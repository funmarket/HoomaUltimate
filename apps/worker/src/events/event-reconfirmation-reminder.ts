import type { PrismaClient } from "@hooma/database";
import { EVENT_RECONFIRM_OPENS_BEFORE_MS } from "@hooma/domain/events";

const PAGE_SIZE = 500;

/**
 * Reminds confirmed players to reconfirm, once the 24-hour window before kickoff has opened, for
 * Play games whose organiser enabled reconfirmation. One in-app notification per player and game
 * (the dedupe key makes reruns and downtime harmless). It never cancels or penalises anyone.
 */
export async function sendEventReconfirmationReminders(
  database: PrismaClient,
  now = new Date(),
): Promise<{ readonly reminders: number }> {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Reconfirmation reminders require a valid instant");
  }
  const opensBefore = new Date(now.getTime() + EVENT_RECONFIRM_OPENS_BEFORE_MS);
  let reminders = 0;
  let cursor: string | undefined;
  for (;;) {
    const page = await database.eventRsvp.findMany({
      where: {
        status: "CONFIRMED",
        reconfirmedAt: null,
        event: {
          type: "PLAY",
          status: "PUBLISHED",
          startsAt: { gt: now, lte: opensBefore },
          playDetails: { reconfirmationEnabled: true },
        },
      },
      select: {
        id: true,
        eventId: true,
        userId: true,
        event: { select: { createdByUserId: true } },
      },
      orderBy: { id: "asc" },
      take: PAGE_SIZE,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    if (page.length === 0) break;
    cursor = page[page.length - 1]!.id;
    const created = await database.userNotification.createMany({
      data: page
        .filter((rsvp) => rsvp.userId !== rsvp.event.createdByUserId)
        .map((rsvp) => ({
          recipientUserId: rsvp.userId,
          actorUserId: rsvp.event.createdByUserId,
          type: "EVENT_RECONFIRMATION_REMINDER" as const,
          contextType: "EVENT" as const,
          contextId: rsvp.eventId,
          dedupeKey: `event-reconfirmation-reminder:${rsvp.eventId}:${rsvp.userId}`,
          createdAt: now,
        })),
      skipDuplicates: true,
    });
    reminders += created.count;
    if (page.length < PAGE_SIZE) break;
  }
  return { reminders };
}
