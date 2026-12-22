import { utcTimestamp, type Prisma, type PrismaClient } from "@hooma/database";
import { EVENT_NO_SHOW_WINDOW_MS } from "@hooma/domain/events";
import { PLAY_ORGANIZER_HISTORY_LIMIT } from "@hooma/contracts/events";

const BATCH_SIZE = 100;

/** Retain live dependencies and pending work. Never derive media ownership from a rendered cover. */
const dependencies = {
  pitchBookingId: null,
  officiatingMatch: null,
  rideOffers: { none: {} },
  rideOfferOrigins: { none: {} },
  rideRequests: { none: {} },
  rideRequestPickups: { none: {} },
} satisfies Prisma.EventWhereInput;

export async function cleanupOldPlayGames(database: PrismaClient, now = new Date()) {
  const cutoff = new Date(now.getTime() - EVENT_NO_SHOW_WINDOW_MS);
  const candidates = await database.$queryRaw<{ id: string }[]>`
    WITH history AS (
      SELECT id, row_number() OVER (
        PARTITION BY "createdByUserId" ORDER BY "startsAt" DESC, id DESC
      ) AS position
      FROM "Event" WHERE type = 'PLAY' AND status IN ('PUBLISHED', 'COMPLETED')
        AND "startsAt" <= ${utcTimestamp(now)}
    )
    SELECT e.id FROM "Event" e LEFT JOIN history h ON h.id = e.id
    WHERE e.type = 'PLAY' AND (h.position > ${PLAY_ORGANIZER_HISTORY_LIMIT} OR e.status = 'CANCELLED')
      AND e."startsAt" < ${utcTimestamp(cutoff)}
      AND COALESCE(e."endsAt", e."startsAt") < ${utcTimestamp(cutoff)}
      AND e."pitchBookingId" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "OfficiatingMatch" m WHERE m."playEventId" = e.id)
      AND NOT EXISTS (SELECT 1 FROM "RideOffer" o WHERE o."eventId" = e.id OR o."originEventId" = e.id)
      AND NOT EXISTS (SELECT 1 FROM "RideRequest" r WHERE r."eventId" = e.id OR r."pickupEventId" = e.id)
      AND NOT EXISTS (
        SELECT 1 FROM "OutboxEvent" o WHERE o."aggregateType" = 'Event' AND o."aggregateId" = e.id
          AND o.status IN ('PENDING', 'PROCESSING')
      )
    ORDER BY e."startsAt", e.id LIMIT ${BATCH_SIZE}
  `;

  let removed = 0;
  for (const { id } of candidates) {
    const changed = await database.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<{ id: string }[]>`
        SELECT id FROM "Event" WHERE id = ${id} FOR UPDATE SKIP LOCKED
      `;
      if (!locked.length) return false;
      const event = await tx.event.findFirst({
        where: {
          ...dependencies,
          id,
          type: "PLAY",
          status: { in: ["PUBLISHED", "COMPLETED", "CANCELLED"] },
          startsAt: { lt: cutoff },
          OR: [{ endsAt: null }, { endsAt: { lt: cutoff } }],
        },
        select: {
          createdByUserId: true,
          startsAt: true,
          status: true,
          playDetails: { select: { visibility: true } },
          rsvps: {
            where: { status: { in: ["ATTENDED", "NO_SHOW"] } },
            select: { userId: true, status: true },
          },
        },
      });
      if (!event) return false;
      const pending = await tx.outboxEvent.findFirst({
        where: {
          aggregateType: "Event",
          aggregateId: id,
          status: { in: ["PENDING", "PROCESSING"] },
        },
        select: { id: true },
      });
      if (pending) return false;

      if (event.status !== "CANCELLED") {
        const moreRecent = await tx.event.findMany({
          where: {
            type: "PLAY",
            status: { in: ["PUBLISHED", "COMPLETED"] },
            createdByUserId: event.createdByUserId,
            startsAt: { lte: now },
            OR: [
              { startsAt: { gt: event.startsAt } },
              { startsAt: event.startsAt, id: { gt: id } },
            ],
          },
          take: PLAY_ORGANIZER_HISTORY_LIMIT,
          select: { id: true },
        });
        if (moreRecent.length < PLAY_ORGANIZER_HISTORY_LIMIT) return false;
      }

      const outcomes = new Map<
        string,
        { attended: number; noShows: number; gamesOrganized: number }
      >();
      for (const rsvp of event.rsvps) {
        outcomes.set(rsvp.userId, {
          attended: Number(rsvp.status === "ATTENDED"),
          noShows: Number(rsvp.status === "NO_SHOW"),
          gamesOrganized: 0,
        });
      }
      if (event.status !== "CANCELLED" && event.playDetails?.visibility === "OPEN") {
        const organizer = outcomes.get(event.createdByUserId) ?? { attended: 0, noShows: 0 };
        outcomes.set(event.createdByUserId, { ...organizer, gamesOrganized: 1 });
      }
      for (const userId of [...outcomes.keys()].sort()) {
        const { attended, noShows, gamesOrganized } = outcomes.get(userId)!;
        await tx.archivedPlayTotals.upsert({
          where: { userId },
          create: { userId, attended, noShows, gamesOrganized },
          update: {
            attended: { increment: attended },
            noShows: { increment: noShows },
            gamesOrganized: { increment: gamesOrganized },
          },
        });
      }
      await tx.event.delete({ where: { id } });
      return true;
    });
    if (changed) removed++;
  }
  return removed;
}
