import { openPlayCapacitySql, Prisma, type PrismaClient } from "@hooma/database";
import { readWatchCulturalDetails } from "../../events/infrastructure/prisma-watch-cultural-details.js";
import type { DiscoveryRecord, DiscoveryRepository } from "../application/discovery.repository.js";

const discoveryVenueSelect = {
  name: true,
  city: true,
  houma: true,
  latitude: true,
  longitude: true,
  timezone: true,
  moderationStatus: true,
  archivedAt: true,
  images: { orderBy: [{ sortOrder: "asc" }, { id: "asc" }], take: 1, select: { imageUrl: true } },
} satisfies Prisma.PlaceSelect;

type Venue = Prisma.PlaceGetPayload<{ select: typeof discoveryVenueSelect }>;

function projectPublicVenue(place: Venue | null) {
  if (!place || place.moderationStatus !== "APPROVED" || place.archivedAt !== null) return null;
  return {
    name: place.name,
    coverUrl: place.images[0]?.imageUrl ?? null,
    point:
      place.latitude !== null && place.longitude !== null
        ? { latitude: place.latitude.toNumber(), longitude: place.longitude.toNumber() }
        : null,
  };
}

export class PrismaDiscoveryRepository implements DiscoveryRepository {
  constructor(private readonly db: PrismaClient) {}

  async listCurrent(input: {
    readonly now: Date;
    readonly lookaheadUntil: Date;
    readonly justStartedSince: Date;
    readonly gamerActiveSince: Date;
    readonly limit: number;
    readonly separateEventTypes?: boolean;
  }): Promise<DiscoveryRecord[]> {
    const [{ events, watchDetails }, teamGames, gamerMatches] = await Promise.all([
      this.db.$transaction(
        async (tx) => {
          const plays = await tx.$queryRaw<{ id: string }[]>`
          SELECT e.id FROM "Event" e
          JOIN "PlayEventDetails" play ON play."eventId" = e.id
          LEFT JOIN "Community" community ON community.id = e."communityId"
          WHERE e.type = 'PLAY' AND e.status = 'PUBLISHED' AND play.visibility = 'OPEN'
            AND (e."communityId" IS NULL OR community.visibility = 'PUBLIC')
            AND (play."homeNowShared" IS TRUE OR
              (play."homeNowShared" IS NULL AND community.visibility = 'PUBLIC'))
            AND e."startsAt" > CAST(${input.now.toISOString()} AS timestamp)
            AND e."startsAt" <= CAST(${input.lookaheadUntil.toISOString()} AS timestamp)
            AND ${openPlayCapacitySql}
          ORDER BY e."startsAt", e.id
          LIMIT ${input.limit}
        `;
          const eventWhere: Prisma.EventWhereInput = {
            status: "PUBLISHED",
            startsAt: { lte: input.lookaheadUntil },
            OR: [
              { id: { in: plays.map(({ id }) => id) } },
              {
                type: "WATCH",
                place: { moderationStatus: "APPROVED", archivedAt: null },
                OR: [
                  { startsAt: { gt: input.now } },
                  { endsAt: { gt: input.now } },
                  { endsAt: null, startsAt: { gt: input.justStartedSince } },
                ],
              },
            ],
          };
          const readEvents = (where: Prisma.EventWhereInput) =>
            tx.event.findMany({
              where,
              orderBy: [{ startsAt: "asc" }, { id: "asc" }],
              take: input.limit,
              select: {
                id: true,
                type: true,
                title: true,
                description: true,
                startsAt: true,
                endsAt: true,
                timezone: true,
                community: { select: { id: true, name: true, city: true, houma: true } },
                place: { select: discoveryVenueSelect },
              },
            });
          const events = input.separateEventTypes
            ? (
                await Promise.all([
                  readEvents({ ...eventWhere, type: "PLAY" }),
                  readEvents({ ...eventWhere, type: "WATCH" }),
                ])
              ).flat()
            : await readEvents(eventWhere);
          const watchDetails = await readWatchCulturalDetails(
            tx,
            events.filter(({ type }) => type === "WATCH").map(({ id }) => id),
          );
          return { events, watchDetails };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
      ),
      this.db.teamGame.findMany({
        where: {
          status: "CONFIRMED",
          scheduledAt: { lte: input.lookaheadUntil },
          AND: [
            {
              OR: [
                { scheduledAt: { gte: input.now } },
                { scheduledAt: { gte: input.justStartedSince } },
                { endsAt: { gt: input.now } },
              ],
            },
            {
              OR: [
                { homeTeam: { communityId: null } },
                { homeTeam: { community: { visibility: "PUBLIC" } } },
              ],
            },
          ],
        },
        orderBy: [{ scheduledAt: "asc" }, { id: "asc" }],
        take: input.limit,
        select: {
          id: true,
          scheduledAt: true,
          endsAt: true,
          homeTeam: {
            select: {
              id: true,
              name: true,
              city: true,
              houma: true,
              community: { select: { id: true, name: true, city: true, houma: true } },
            },
          },
          awayTeam: { select: { name: true } },
          place: { select: discoveryVenueSelect },
        },
      }),
      this.db.gamerChallenge.findMany({
        where: {
          status: "ACCEPTED",
          respondedAt: { gte: input.gamerActiveSince, lte: input.now },
        },
        orderBy: [{ respondedAt: "desc" }, { id: "asc" }],
        take: input.limit,
        select: {
          id: true,
          respondedAt: true,
          game: { select: { slug: true, name: true } },
          challengerProfile: {
            select: {
              handle: true,
              user: { select: { presentation: { select: { displayName: true } } } },
            },
          },
          challengedProfile: {
            select: {
              handle: true,
              user: { select: { presentation: { select: { displayName: true } } } },
            },
          },
        },
      }),
    ]);

    return [
      ...events.flatMap((event): DiscoveryRecord[] => {
        if (event.type === "PLAY") {
          return [
            {
              kind: "EVENT",
              id: event.id,
              type: event.type,
              title: event.title,
              description: event.description,
              startsAt: event.startsAt,
              endsAt: event.endsAt,
              timeZone: event.timezone,
              publicVenue: projectPublicVenue(event.place),
              context: {
                communityId: event.community?.id ?? null,
                communityName: event.community?.name ?? null,
                city: event.community?.city ?? null,
                houma: event.community?.houma ?? null,
              },
            },
          ];
        }

        if (!event.place) return [];
        return [
          {
            kind: "EVENT",
            id: event.id,
            type: event.type,
            title: event.title,
            description: event.description,
            startsAt: event.startsAt,
            endsAt: event.endsAt,
            timeZone: event.timezone,
            publicVenue: projectPublicVenue(event.place),
            coverUrl: watchDetails.get(event.id)?.imageUrl ?? null,
            context: {
              communityId: null,
              communityName: null,
              city: event.place.city,
              houma: event.place.houma,
            },
          },
        ];
      }),
      ...teamGames.flatMap((game): DiscoveryRecord[] => {
        if (!game.scheduledAt) return [];
        const community = game.homeTeam.community;
        return [
          {
            kind: "TEAM_GAME",
            id: game.id,
            scheduledAt: game.scheduledAt,
            endsAt: game.endsAt,
            timeZone:
              game.place?.moderationStatus === "APPROVED" && game.place.archivedAt === null
                ? game.place.timezone
                : null,
            publicVenue: projectPublicVenue(game.place),
            homeTeamId: game.homeTeam.id,
            homeTeamName: game.homeTeam.name,
            awayTeamName: game.awayTeam.name,
            context: {
              communityId: community?.id ?? null,
              communityName: community?.name ?? null,
              city: community?.city ?? game.homeTeam.city,
              houma: community?.houma ?? game.homeTeam.houma,
            },
          },
        ];
      }),
      ...gamerMatches.flatMap((match): DiscoveryRecord[] => {
        if (!match.respondedAt) return [];
        return [
          {
            kind: "GAMER_MATCH_READY",
            id: match.id,
            respondedAt: match.respondedAt,
            gameSlug: match.game.slug,
            gameName: match.game.name,
            challengerName:
              match.challengerProfile.user.presentation?.displayName ??
              match.challengerProfile.handle,
            challengedName:
              match.challengedProfile.user.presentation?.displayName ??
              match.challengedProfile.handle,
            challengerHandle: match.challengerProfile.handle,
            challengedHandle: match.challengedProfile.handle,
          },
        ];
      }),
    ];
  }
}
