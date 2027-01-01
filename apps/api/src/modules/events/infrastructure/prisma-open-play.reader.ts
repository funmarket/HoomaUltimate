import { openPlayCapacitySql } from "@hooma/database";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { OpenPlayCalendar, PlayMatchCreator } from "@hooma/contracts/events";
import type { EventOpenPlayListInput } from "../application/event.repository.js";

export const OPEN_PLAY_CALENDAR_LIMIT = 500;

type Filters = Pick<EventOpenPlayListInput, "format" | "communityId" | "before" | "placeId">;

/** The list filters as a Prisma condition. */
export function openPlayFilterWhere(input: Filters): Prisma.EventWhereInput {
  return {
    ...(input.communityId ? { communityId: input.communityId } : {}),
    ...(input.placeId
      ? {
          placeId: input.placeId,
          OR: [{ communityId: null }, { community: { visibility: "PUBLIC" } }],
        }
      : {}),
    ...(input.format ? { playDetails: { is: { visibility: "OPEN", format: input.format } } } : {}),
    ...(input.before ? { AND: [{ startsAt: { lt: input.before } }] } : {}),
  };
}

/** The same filters for the capacity-aware query (`e` is Event, `play` is PlayEventDetails). */
export function openPlayFilterSql(input: Filters): Prisma.Sql {
  return Prisma.join(
    [
      Prisma.sql`TRUE`,
      ...(input.communityId ? [Prisma.sql`e."communityId" = ${input.communityId}`] : []),
      ...(input.placeId
        ? [
            Prisma.sql`e."placeId" = ${input.placeId} AND (e."communityId" IS NULL OR EXISTS (SELECT 1 FROM "Community" c WHERE c.id = e."communityId" AND c.visibility = 'PUBLIC'))`,
          ]
        : []),
      ...(input.format ? [Prisma.sql`play.format::text = ${input.format}`] : []),
      ...(input.before
        ? [Prisma.sql`e."startsAt" < CAST(${input.before.toISOString()} AS timestamp)`]
        : []),
    ],
    " AND ",
  );
}

/** Each game's organiser, by event id; a creator without a presentation has none. */
export async function readMatchOrganisers(
  db: PrismaClient,
  eventIds: string[],
): Promise<Map<string, PlayMatchCreator>> {
  if (!eventIds.length) return new Map();
  const events = await db.event.findMany({
    where: { id: { in: eventIds } },
    select: { id: true, createdByUserId: true },
  });
  const presentations = await db.userPresentation.findMany({
    where: { userId: { in: events.map(({ createdByUserId }) => createdByUserId) } },
    select: { userId: true, username: true, displayName: true, photoUrl: true },
  });
  const byUser = new Map(presentations.map(({ userId, ...person }) => [userId, person]));
  return new Map(
    events.flatMap((event) => {
      const person = byUser.get(event.createdByUserId);
      return person ? [[event.id, person] as const] : [];
    }),
  );
}

/** When upcoming open games are, for the day strip and the HOOMA choice. */
export async function readOpenPlayCalendar(
  db: PrismaClient,
  availableOnly: boolean,
): Promise<OpenPlayCalendar> {
  const now = new Date();
  const select = {
    startsAt: true,
    community: { select: { id: true, name: true } },
    playDetails: { select: { format: true } },
  } satisfies Prisma.EventSelect;
  const orderBy: Prisma.EventOrderByWithRelationInput[] = [{ startsAt: "asc" }, { id: "asc" }];
  const rows = availableOnly
    ? await db.$transaction(
        async (tx) => {
          const eligible = await tx.$queryRaw<{ id: string }[]>`
            SELECT e.id FROM "Event" e
            JOIN "PlayEventDetails" play ON play."eventId" = e.id
            WHERE e.type = 'PLAY' AND e.status = 'PUBLISHED' AND play.visibility = 'OPEN'
              AND e."startsAt" > CAST(${now.toISOString()} AS timestamp)
              AND ${openPlayCapacitySql}
            ORDER BY e."startsAt", e.id
            LIMIT ${OPEN_PLAY_CALENDAR_LIMIT + 1}
          `;
          return tx.event.findMany({
            where: { id: { in: eligible.map(({ id }) => id) } },
            orderBy,
            select,
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      )
    : await db.event.findMany({
        where: {
          type: "PLAY",
          status: "PUBLISHED",
          playDetails: { is: { visibility: "OPEN" } },
          startsAt: { gt: now },
        },
        orderBy,
        take: OPEN_PLAY_CALENDAR_LIMIT + 1,
        select,
      });
  return {
    items: rows.slice(0, OPEN_PLAY_CALENDAR_LIMIT).map((row) => ({
      startsAt: row.startsAt.toISOString(),
      format: row.playDetails?.format ?? null,
      community: row.community,
    })),
    truncated: rows.length > OPEN_PLAY_CALENDAR_LIMIT,
  };
}

/** Adds each game's map point: its pitch's coordinates, else the point stored on the game. */
export async function withMapLocations<T extends { items: { id: string }[] }>(
  db: PrismaClient,
  page: T,
) {
  const events = await db.event.findMany({
    where: { id: { in: page.items.map(({ id }) => id) } },
    select: {
      id: true,
      place: { select: { latitude: true, longitude: true } },
      playDetails: {
        select: { venueLatitude: true, venueLongitude: true, venuePinApproximate: true },
      },
    },
  });
  const byId = new Map(
    events.map(({ id, place, playDetails }) => {
      if (place?.latitude != null && place.longitude != null)
        return [
          id,
          {
            latitude: Number(place.latitude),
            longitude: Number(place.longitude),
            approximate: false,
          },
        ];
      const { venueLatitude, venueLongitude, venuePinApproximate } = playDetails ?? {};
      return [
        id,
        venueLatitude != null && venueLongitude != null
          ? {
              latitude: venueLatitude,
              longitude: venueLongitude,
              approximate: Boolean(venuePinApproximate),
            }
          : undefined,
      ];
    }),
  );
  return {
    ...page,
    items: page.items.map((item) => {
      const mapLocation = byId.get(item.id);
      return mapLocation ? { ...item, mapLocation } : item;
    }),
  };
}
