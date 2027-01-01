import {
  openPlayFilterSql,
  openPlayFilterWhere,
  readMatchOrganisers,
  readOpenPlayCalendar,
  withMapLocations,
} from "./prisma-open-play.reader.js";
import type { MatchLocation } from "../application/match-location.js";
import { readWatchCulturalDetails } from "./prisma-watch-cultural-details.js";
import { occupiedPlayRsvpStatuses, openPlayCapacitySql } from "@hooma/database";
import {
  footballFormatLabel,
  type EventCreateInput,
  type EventFormationInput,
  type EventUpdateInput,
} from "@hooma/contracts";
import {
  type PublicEvent,
  type PlayShareGroup,
  playPitchContributionSchema,
  PLAY_ORGANIZER_HISTORY_LIMIT,
  WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
  WATCH_MATCH_LOGO_RECONCILE_TOPIC,
} from "@hooma/contracts/events";
import {
  EVENT_CANCELLED_NOTIFY_TOPIC,
  EVENT_INVITATION_NOTIFY_TOPIC,
  EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
} from "@hooma/contracts/events";
import { AppError } from "../../../http/errors/app-error.js";
import { Prisma, type PrismaClient } from "@hooma/database";
import { eventChatWindow, eventCheckInOpensAt } from "../domain/event-policy.js";
import type {
  FormationSaveOutcome,
  AttendedClearOutcome,
  AttendedMarkOutcome,
  EventAccessRecord,
  EventOpenPlayListInput,
  EventPublicListInput,
  EventRepository,
  NoShowClearOutcome,
  NoShowOutcome,
  PlayParticipantPerson,
  ReconfirmOutcome,
  SharedPlayBoardRead,
} from "../application/event.repository.js";

const recentPlayOrder: Prisma.EventOrderByWithRelationInput[] = [
  { startsAt: "desc" },
  { id: "desc" },
];

function organizerPlayWhere(userId: string): Prisma.EventWhereInput {
  return {
    type: "PLAY",
    status: { in: ["PUBLISHED", "COMPLETED"] },
    createdByUserId: userId,
  };
}

/** One history selection for both Mine and Play Again, independent of page size. */
function organizerPlayHistory<T extends Prisma.EventSelect>(
  db: Prisma.TransactionClient,
  userId: string,
  now: Date,
  select: T,
) {
  return db.event.findMany({
    where: { ...organizerPlayWhere(userId), startsAt: { lte: now } },
    orderBy: recentPlayOrder,
    take: PLAY_ORGANIZER_HISTORY_LIMIT,
    select,
  });
}

const occupiedRsvpWhere: Prisma.EventRsvpWhereInput = {
  status: { in: [...occupiedPlayRsvpStatuses] },
};

const publicEventSelect = Prisma.validator<Prisma.EventSelect>()({
  id: true,
  communityId: true,
  placeId: true,
  createdByUserId: true,
  type: true,
  status: true,
  title: true,
  description: true,
  startsAt: true,
  endsAt: true,
  timezone: true,
  venueName: true,
  address: true,
  capacity: true,
  waitlistEnabled: true,
  entryFeeMinor: true,
  currency: true,
  community: { select: { id: true, name: true, slug: true } },
  place: {
    select: {
      id: true,
      slug: true,
      name: true,
      address: true,
      city: true,
      countryCode: true,
      houma: true,
      category: true,
      archivedAt: true,
      ownerships: { where: { revokedAt: null }, select: { userId: true } },
    },
  },
  playDetails: true,
  watchDetails: true,
  _count: {
    select: {
      rsvps: { where: occupiedRsvpWhere },
      checkIns: true,
    },
  },
});

const playerInviteSelect = Prisma.validator<Prisma.EventPlayerInviteSelect>()({
  id: true,
  eventId: true,
  targetUserId: true,
  invitedByUserId: true,
  status: true,
});

type PublicEventRow = Prisma.EventGetPayload<{ select: typeof publicEventSelect }>;
type CulturalDetails = {
  eventId: string;
  culturalCategory: string;
  imageUrl: string | null;
};

function playViewerWhere(userId: string | null): Prisma.EventWhereInput {
  if (userId === null) return { playDetails: { is: { visibility: "OPEN" } } };
  return {
    OR: [
      { playDetails: { is: { visibility: "OPEN" } } },
      { createdByUserId: userId },
      {
        community: {
          is: {
            memberships: {
              some: { userId, leftAt: null, role: { in: ["FOUNDER", "COACH"] } },
            },
          },
        },
      },
      {
        rsvps: { some: { userId, status: { in: ["CONFIRMED", "WAITLISTED", "ATTENDED"] } } },
      },
      {
        playerInvites: {
          some: { targetUserId: userId, status: { in: ["PENDING", "ACCEPTED"] } },
        },
      },
    ],
  };
}

function activeShareMembership(userId: string) {
  return { status: "ACTIVE" as const, memberships: { some: { userId, leftAt: null } } };
}

async function requirePlayShareMembership(
  db: Prisma.TransactionClient,
  userId: string,
  group: PlayShareGroup,
) {
  const where = { id: group.targetId, ...activeShareMembership(userId) };
  const target =
    group.kind === "HOOMA"
      ? await db.community.findFirst({ where, select: { id: true } })
      : await db.athletesCommunity.findFirst({ where, select: { id: true } });
  if (!target)
    throw new AppError(
      403,
      "PLAY_SHARE_MEMBER_REQUIRED",
      "Active sharing-group membership required",
    );
}

/** Recorded Play outcomes per user: ATTENDED and NO_SHOW rows on Play games only. */
export async function attendanceTalliesFor(db: Pick<PrismaClient, "eventRsvp">, userIds: string[]) {
  const tallies = new Map<string, { attended: number; noShow: number }>();
  if (userIds.length === 0) return tallies;
  const rows = await db.eventRsvp.groupBy({
    by: ["userId", "status"],
    where: {
      userId: { in: userIds },
      status: { in: ["ATTENDED", "NO_SHOW"] },
      event: { type: "PLAY" },
    },
    _count: { _all: true },
  });
  for (const row of rows) {
    const tally = tallies.get(row.userId) ?? { attended: 0, noShow: 0 };
    if (row.status === "ATTENDED") tally.attended = row._count._all;
    else tally.noShow = row._count._all;
    tallies.set(row.userId, tally);
  }
  return tallies;
}

/** Public User Card totals; counts only, derived from the same recorded outcomes as the organizer's view. */
export async function playAttendanceTotals(
  db: Pick<PrismaClient, "eventRsvp">,
  userId: string,
): Promise<{ attended: number; noShows: number }> {
  const tally = (await attendanceTalliesFor(db, [userId])).get(userId);
  return { attended: tally?.attended ?? 0, noShows: tally?.noShow ?? 0 };
}

export function countPublicPlayOrganizerGames(
  db: Pick<PrismaClient, "event">,
  userId: string,
  now = new Date(),
) {
  return db.event.count({
    where: {
      createdByUserId: userId,
      type: "PLAY",
      status: { in: ["PUBLISHED", "COMPLETED"] },
      startsAt: { lte: now },
      playDetails: { is: { visibility: "OPEN" } },
    },
  });
}

/** Who the organiser appoints as referee on Play creation: the organiser, or a HOOMA username that must accept. */
export type PlayRefereeTarget =
  { readonly mode: "SELF" } | { readonly mode: "USERNAME"; readonly username: string };

const chatAuthor = {
  user: {
    select: { presentation: { select: { displayName: true, username: true, photoUrl: true } } },
  },
} as const;

export class PrismaEventRepository implements EventRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly appointPlayReferee?: (
      tx: Prisma.TransactionClient,
      eventId: string,
      organizerId: string,
      target: PlayRefereeTarget,
    ) => Promise<void>,
  ) {}

  async listPlayShareTargets(userId: string) {
    const where = activeShareMembership(userId);
    const select = { id: true, name: true } as const;
    const [hoomas, athletes] = await Promise.all([
      this.db.community.findMany({ where, select, orderBy: { name: "asc" } }),
      this.db.athletesCommunity.findMany({ where, select, orderBy: { name: "asc" } }),
    ]);
    return [
      ...hoomas.map((row) => ({ ...row, kind: "HOOMA" as const })),
      ...athletes.map((row) => ({ ...row, kind: "ATHLETES" as const })),
    ];
  }

  async listSharedPlay(userId: string, group: PlayShareGroup, now: Date) {
    const rows = await this.db.event.findMany({
      ...(await this.sharedPlayQuery(userId, group, now)),
      select: { id: true, title: true, startsAt: true, timezone: true },
    });
    return rows.map((row) => ({ ...row, startsAt: row.startsAt.toISOString() }));
  }

  async listSharedPlayBoard(
    userId: string,
    group: PlayShareGroup,
    now: Date,
    placement?: "HOME",
  ): Promise<SharedPlayBoardRead[]> {
    const rows = await this.db.$transaction(
      async (tx) => {
        await requirePlayShareMembership(tx, userId, group);
        const targetColumn =
          group.kind === "HOOMA" ? Prisma.sql`p."shareHoomaId"` : Prisma.sql`p."shareAthletesId"`;
        // Compare the occupied RSVP count against each event's own capacity before limiting.
        // Membership, eligibility and projection share one snapshot so a concurrent RSVP
        // cannot make the selected ID page disagree with the projected seat count.
        // startsAt is UTC in a timestamp column; compare as UTC without the session timezone.
        const eligible = await tx.$queryRaw<{ id: string }[]>`
          SELECT e.id
          FROM "Event" e
          JOIN "PlayEventDetails" p ON p."eventId" = e.id
          WHERE ${targetColumn} = ${group.targetId}
            ${placement === "HOME" ? Prisma.sql`AND p."homeNowShared" IS NOT FALSE` : Prisma.empty}
            AND p."visibility" = 'OPEN'
            AND e."type" = 'PLAY'
            AND e."status" = 'PUBLISHED'
            AND e."startsAt" > CAST(${now.toISOString()} AS timestamp)
            AND ${openPlayCapacitySql}
          ORDER BY e."startsAt", e.id
          LIMIT 30
        `;
        if (eligible.length === 0) return [];
        return tx.event.findMany({
          where: { id: { in: eligible.map(({ id }) => id) } },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          select: {
            id: true,
            title: true,
            startsAt: true,
            timezone: true,
            venueName: true,
            address: true,
            capacity: true,
            waitlistEnabled: true,
            entryFeeMinor: true,
            createdByUserId: true,
            playDetails: { select: { format: true } },
            place: { select: { id: true, name: true, moderationStatus: true, archivedAt: true } },
            rsvps: { where: { userId }, select: { status: true } },
            _count: { select: { rsvps: { where: occupiedRsvpWhere } } },
          },
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const publicPlaces = new Map<string, string>();
    for (const { place } of rows) {
      if (place?.moderationStatus === "APPROVED" && place.archivedAt === null)
        publicPlaces.set(place.id, place.name);
    }
    const covers = await this.placeCovers([...publicPlaces.keys()], {
      moderationStatus: "APPROVED",
      archivedAt: null,
    });
    return rows.map((row) => ({
      match: {
        id: row.id,
        title: row.title,
        startsAt: row.startsAt.toISOString(),
        timezone: row.timezone,
        venueLabel: row.place
          ? (publicPlaces.get(row.place.id) ?? null)
          : (row.venueName ?? row.address),
        format: row.playDetails?.format ?? null,
        coverUrl: row.place ? (covers.get(row.place.id) ?? null) : null,
      },
      capacity: row.capacity,
      waitlistEnabled: row.waitlistEnabled,
      occupiedSeats: row._count.rsvps,
      isCreator: row.createdByUserId === userId,
      hasEntryFee: row.entryFeeMinor > 0n,
      viewerRsvp: row.rsvps[0]?.status ?? null,
    }));
  }

  private async sharedPlayQuery(userId: string, group: PlayShareGroup, now: Date) {
    await requirePlayShareMembership(this.db, userId, group);
    const target = { id: group.targetId, ...activeShareMembership(userId) };
    return {
      where: {
        type: "PLAY",
        status: "PUBLISHED",
        startsAt: { gt: now },
        ...playViewerWhere(userId),
        playDetails: {
          is: {
            visibility: "OPEN",
            ...(group.kind === "HOOMA" ? { shareHooma: target } : { shareAthletes: target }),
          },
        },
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: 30,
    } satisfies Prisma.EventFindManyArgs;
  }

  /** Places an existing upcoming public Play game in one community the sharer belongs to. */
  async placePlayCommunityShare(userId: string, eventId: string, group: PlayShareGroup) {
    await this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: {
          type: true,
          status: true,
          startsAt: true,
          playDetails: {
            select: { visibility: true, shareHoomaId: true, shareAthletesId: true },
          },
        },
      });
      if (
        event.type !== "PLAY" ||
        !event.playDetails ||
        event.status !== "PUBLISHED" ||
        event.startsAt <= new Date() ||
        event.playDetails.visibility !== "OPEN"
      )
        throw new AppError(
          409,
          "PLAY_SHARE_UNAVAILABLE",
          "Only upcoming public matches can be shared with a Squad or HOOMA Community",
        );
      await requirePlayShareMembership(tx, userId, group);
      // An existing placement is never overwritten; repeating the same placement is a safe retry.
      const { shareHoomaId, shareAthletesId } = event.playDetails;
      if (shareHoomaId || shareAthletesId) {
        const same =
          group.kind === "HOOMA"
            ? shareHoomaId === group.targetId
            : shareAthletesId === group.targetId;
        if (same) return;
        throw new AppError(
          409,
          "PLAY_SHARE_ALREADY_PLACED",
          "This match is already shared with a group",
        );
      }
      await tx.playEventDetails.update({
        where: { eventId },
        data:
          group.kind === "HOOMA"
            ? { shareHoomaId: group.targetId }
            : { shareAthletesId: group.targetId },
      });
    });
  }

  async playHomeShare(userId: string, eventId: string, shared?: boolean) {
    return this.db.$transaction(async (tx) => {
      if (shared !== undefined) await lockEvent(tx, eventId);
      const event = await tx.event.findUnique({
        where: { id: eventId },
        select: {
          createdByUserId: true,
          type: true,
          status: true,
          startsAt: true,
          community: { select: { visibility: true } },
          playDetails: { select: { visibility: true, homeNowShared: true } },
        },
      });
      if (!event || event.type !== "PLAY" || !event.playDetails)
        throw new AppError(404, "EVENT_NOT_FOUND", "Game not found");
      if (event.createdByUserId !== userId) {
        if (
          event.playDetails.visibility === "PRIVATE" ||
          (event.community && event.community.visibility !== "PUBLIC")
        )
          throw new AppError(404, "EVENT_NOT_FOUND", "Game not found");
        throw new AppError(
          403,
          "EVENT_MANAGE_FORBIDDEN",
          "Only the organizer can share this game to Home",
        );
      }
      const eligible =
        event.status === "PUBLISHED" &&
        event.startsAt > new Date() &&
        event.playDetails.visibility === "OPEN" &&
        (!event.community || event.community.visibility === "PUBLIC");
      if (shared === true && !eligible)
        throw new AppError(
          409,
          "PLAY_HOME_SHARE_UNAVAILABLE",
          "Only upcoming public games can be shared to HOOMA NOW",
        );
      if (shared !== undefined) {
        await tx.playEventDetails.update({ where: { eventId }, data: { homeNowShared: shared } });
      }
      return {
        eligible,
        shared:
          eligible &&
          (shared ?? event.playDetails.homeNowShared ?? event.community?.visibility === "PUBLIC"),
      };
    });
  }

  async listPublic(input: EventPublicListInput) {
    if (input.type === "PLAY") return { items: [], nextCursor: null };
    const rows = await this.db.event.findMany({
      where: {
        type: "WATCH",
        place: { is: { moderationStatus: "APPROVED", archivedAt: null } },
        status: "PUBLISHED",
        startsAt: { gte: input.from },
        ...(input.communityId ? { communityId: input.communityId } : {}),
        ...(input.placeId ? { placeId: input.placeId } : {}),
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: publicEventSelect,
    });
    return this.serializePage(rows, input.limit, true);
  }

  async listOpenPlay(input: EventOpenPlayListInput) {
    const listed = await this.openPlayPage(input);
    const page = input.located ? await withMapLocations(this.db, listed) : listed;
    if (!input.organiser) return page;
    const organisers = await readMatchOrganisers(
      this.db,
      page.items.map(({ id }) => id),
    );
    return {
      ...page,
      items: page.items.map((item) => {
        const organiser = organisers.get(item.id);
        return organiser ? { ...item, organiser } : item;
      }),
    };
  }

  openPlayCalendar(availableOnly: boolean) {
    return readOpenPlayCalendar(this.db, availableOnly);
  }

  private async openPlayPage(input: EventOpenPlayListInput) {
    // Other callers, such as Ride's destination picker, can still link to a full future game.
    if (!input.availableOnly) {
      const rows = await this.db.event.findMany({
        where: {
          type: "PLAY",
          playDetails: { is: { visibility: "OPEN" } },
          status: "PUBLISHED",
          startsAt: { gt: input.from },
          ...openPlayFilterWhere(input),
        },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: input.limit + 1,
        ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
        select: publicEventSelect,
      });
      return this.serializePage(rows, input.limit, false);
    }

    const rows = await this.db.$transaction(
      async (tx) => {
        const cursor = input.cursor
          ? await tx.event.findUnique({
              where: { id: input.cursor },
              select: { startsAt: true, id: true },
            })
          : null;
        if (input.cursor && !cursor) return [];
        const from = new Date(Math.max(Date.now(), input.from.getTime()));
        const eligible = await tx.$queryRaw<{ id: string }[]>`
        SELECT e.id FROM "Event" e
        JOIN "PlayEventDetails" play ON play."eventId" = e.id
        WHERE e.type = 'PLAY' AND e.status = 'PUBLISHED' AND play.visibility = 'OPEN'
          AND e."startsAt" > CAST(${from.toISOString()} AS timestamp)
          AND ${openPlayCapacitySql}
          AND ${openPlayFilterSql(input)}
          ${cursor ? Prisma.sql`AND (e."startsAt", e.id) > (CAST(${cursor.startsAt.toISOString()} AS timestamp), ${cursor.id})` : Prisma.empty}
        ORDER BY e."startsAt", e.id
        LIMIT ${input.limit + 1}
      `;
        return tx.event.findMany({
          where: { id: { in: eligible.map(({ id }) => id) } },
          orderBy: [{ startsAt: "asc" }, { id: "asc" }],
          select: publicEventSelect,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return this.serializePage(rows, input.limit, false);
  }

  async getPlayOfficialResult(eventId: string) {
    return this.db.playOfficialResult.findUnique({
      where: { eventId, report: { status: "CONFIRMED" }, event: { status: "COMPLETED" } },
      select: { homeScore: true, awayScore: true },
    });
  }

  async unpinnedMatch(eventId: string) {
    const row = await this.db.playEventDetails.findFirst({
      where: { eventId, venueLatitude: null },
      select: { event: { select: { address: true, placeId: true, communityId: true } } },
    });
    return row?.event ?? null;
  }

  async setMatchLocation(eventId: string, location: MatchLocation) {
    await this.db.playEventDetails.update({
      where: { eventId },
      data: {
        venueLatitude: location.latitude,
        venueLongitude: location.longitude,
        venuePinApproximate: location.approximate,
      },
    });
  }

  async manualVenuePin(eventId: string) {
    const row = await this.db.playEventDetails.findUnique({
      // An approximate point is for the map only: never edited, never navigated to.
      where: {
        eventId,
        venuePinApproximate: false,
        event: { placeId: null, pitchBookingId: null },
      },
      select: { venueLatitude: true, venueLongitude: true },
    });
    if (row?.venueLatitude == null || row.venueLongitude == null) return null;
    return { latitude: row.venueLatitude, longitude: row.venueLongitude };
  }

  async getPublic(eventId: string, includeCancelled = false, includePlayCreator = false) {
    const row = await this.db.event.findFirst({
      where: {
        id: eventId,
        status: {
          in: includeCancelled
            ? ["PUBLISHED", "COMPLETED", "CANCELLED"]
            : ["PUBLISHED", "COMPLETED"],
        },
        OR: [
          { type: "PLAY" },
          {
            type: "WATCH",
            place: { is: { moderationStatus: "APPROVED", archivedAt: null } },
          },
        ],
      },
      select: publicEventSelect,
    });
    if (!row) return null;
    const includeCreator = includePlayCreator && row.type === "PLAY";
    const [cultural, cover, creator, playGamesOrganized] = await Promise.all([
      row.type === "WATCH"
        ? this.db.watchCulturalEventDetails.findUnique({ where: { eventId } })
        : null,
      row.placeId
        ? this.db.placeImage.findFirst({
            where: { placeId: row.placeId },
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            select: { imageUrl: true },
          })
        : null,
      includeCreator
        ? this.db.userPresentation.findUnique({
            where: { userId: row.createdByUserId },
            select: { username: true, displayName: true, photoUrl: true },
          })
        : null,
      includeCreator ? countPublicPlayOrganizerGames(this.db, row.createdByUserId) : undefined,
    ]);
    const result: PublicEvent = serializePublicEvent(
      row,
      cultural ?? undefined,
      cover?.imageUrl ?? null,
    );
    return includeCreator
      ? { ...result, creator: creator ? { ...creator, playGamesOrganized } : null }
      : result;
  }

  async access(eventId: string): Promise<EventAccessRecord | null> {
    const event = await this.db.event.findUnique({
      where: { id: eventId },
      select: {
        communityId: true,
        placeId: true,
        type: true,
        createdByUserId: true,
        status: true,
        startsAt: true,
        endsAt: true,
        entryFeeMinor: true,
        playDetails: { select: { visibility: true, format: true, reconfirmationEnabled: true } },
      },
    });
    if (!event) return null;
    const base = {
      communityId: event.communityId,
      placeId: event.placeId,
      type: event.type,
      createdByUserId: event.createdByUserId,
      status: event.status,
      startsAt: event.startsAt,
      endsAt: event.endsAt,
      entryFeeMinor: event.entryFeeMinor,
      playVisibility: event.playDetails?.visibility ?? null,
      playFormat: event.playDetails?.format ?? null,
      playReconfirmation: event.playDetails?.reconfirmationEnabled ?? false,
    };
    if (event.type !== "WATCH") return { ...base, watchKind: null };
    const cultural = await this.db.watchCulturalEventDetails.findUnique({
      where: { eventId },
      select: { eventId: true },
    });
    return { ...base, watchKind: cultural ? "CULTURAL" : "MATCH" };
  }

  async canAccessPlay(eventId: string, userId: string | null): Promise<boolean> {
    return Boolean(
      await this.db.event.findFirst({
        where: {
          id: eventId,
          type: "PLAY",
          status: { in: ["PUBLISHED", "COMPLETED"] },
          ...playViewerWhere(userId),
        },
        select: { id: true },
      }),
    );
  }

  /** Historical read of a cancelled Play game: its organisers and players only; never joinable or discoverable. */
  async canViewCancelledPlay(eventId: string, userId: string): Promise<boolean> {
    return Boolean(
      await this.db.event.findFirst({
        where: {
          id: eventId,
          type: "PLAY",
          status: "CANCELLED",
          OR: [
            { createdByUserId: userId },
            {
              community: {
                is: {
                  memberships: {
                    some: { userId, leftAt: null, role: { in: ["FOUNDER", "COACH"] } },
                  },
                },
              },
            },
            {
              rsvps: { some: { userId, status: { in: ["CONFIRMED", "WAITLISTED", "ATTENDED"] } } },
            },
          ],
        },
        select: { id: true },
      }),
    );
  }

  getRsvp(eventId: string, userId: string) {
    return this.db.eventRsvp.findUnique({
      where: { eventId_userId: { eventId, userId } },
      select: { status: true, reconfirmedAt: true },
    });
  }

  async reconfirm(eventId: string, userId: string): Promise<ReconfirmOutcome> {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const rsvp = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId } },
        select: { id: true, status: true, reconfirmedAt: true },
      });
      if (!rsvp || rsvp.status !== "CONFIRMED") return "NOT_CONFIRMED";
      if (rsvp.reconfirmedAt) return "ALREADY_RECONFIRMED";
      await tx.eventRsvp.update({ where: { id: rsvp.id }, data: { reconfirmedAt: new Date() } });
      return "RECONFIRMED";
    });
  }

  async formationRoster(eventId: string) {
    const rows = await this.db.eventRsvp.findMany({
      where: { eventId, status: { in: ["CONFIRMED", "ATTENDED"] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        userId: true,
        status: true,
        user: {
          select: {
            presentation: { select: { displayName: true, username: true, photoUrl: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      userId: row.userId,
      status: row.status as "CONFIRMED" | "ATTENDED",
      presentation: row.user.presentation,
    }));
  }

  async attendanceRoster(eventId: string) {
    const rows = await this.db.eventRsvp.findMany({
      where: { eventId, status: { in: ["CONFIRMED", "ATTENDED", "NO_SHOW"] } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: {
        userId: true,
        status: true,
        reconfirmedAt: true,
        user: {
          select: {
            presentation: { select: { displayName: true, username: true, photoUrl: true } },
          },
        },
      },
    });
    return rows.map((row) => ({
      userId: row.userId,
      status: row.status as "CONFIRMED" | "ATTENDED" | "NO_SHOW",
      reconfirmedAt: row.reconfirmedAt,
      presentation: row.user.presentation,
    }));
  }

  attendanceTallies(userIds: string[]) {
    return attendanceTalliesFor(this.db, userIds);
  }

  async markNoShow(eventId: string, targetUserId: string): Promise<NoShowOutcome> {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const event = await tx.event.findUnique({ where: { id: eventId }, select: { status: true } });
      if (!event || event.status === "CANCELLED") return "NOT_ELIGIBLE";
      const rsvp = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId: targetUserId } },
        select: { id: true, status: true },
      });
      if (!rsvp) return "NOT_ELIGIBLE";
      if (rsvp.status === "ATTENDED") return "ATTENDED";
      if (rsvp.status === "NO_SHOW") return "ALREADY_MARKED";
      if (rsvp.status !== "CONFIRMED") return "NOT_ELIGIBLE";
      await tx.eventRsvp.update({ where: { id: rsvp.id }, data: { status: "NO_SHOW" } });
      return "MARKED";
    });
  }

  async clearNoShow(eventId: string, targetUserId: string): Promise<NoShowClearOutcome> {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const rsvp = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId: targetUserId } },
        select: { id: true, status: true },
      });
      if (!rsvp || rsvp.status !== "NO_SHOW") return "NOT_MARKED";
      await tx.eventRsvp.update({ where: { id: rsvp.id }, data: { status: "CONFIRMED" } });
      return "CLEARED";
    });
  }

  /**
   * The organiser records that a confirmed player came. The mark carries no check-in row and no check-in time,
   * so a correction can always tell it apart from a genuine check-in.
   */
  async markAttended(eventId: string, targetUserId: string): Promise<AttendedMarkOutcome> {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      // Only Play attendance is organiser-recorded; Watch attendees check themselves in.
      const event = await tx.event.findUnique({
        where: { id: eventId },
        select: { type: true, status: true },
      });
      if (event?.type !== "PLAY" || event.status === "CANCELLED") return "NOT_ELIGIBLE";
      const rsvp = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId: targetUserId } },
        select: { id: true, status: true },
      });
      if (!rsvp) return "NOT_ELIGIBLE";
      if (rsvp.status === "ATTENDED") return "ALREADY_MARKED";
      // A recorded no-show must be cleared first; it is never silently overwritten.
      if (rsvp.status !== "CONFIRMED") return "NOT_ELIGIBLE";
      await tx.eventRsvp.update({ where: { id: rsvp.id }, data: { status: "ATTENDED" } });
      return "MARKED";
    });
  }

  /** Undoes an organiser mark only; a player's genuine check-in history is never rewritten. */
  async clearAttended(eventId: string, targetUserId: string): Promise<AttendedClearOutcome> {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const rsvp = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId: targetUserId } },
        select: { id: true, status: true, checkedInAt: true },
      });
      if (!rsvp || rsvp.status !== "ATTENDED") return "NOT_MARKED";
      const checkIn = await tx.eventCheckIn.findUnique({
        where: { eventId_userId: { eventId, userId: targetUserId } },
        select: { eventId: true },
      });
      if (checkIn || rsvp.checkedInAt) return "CHECKED_IN";
      await tx.eventRsvp.update({ where: { id: rsvp.id }, data: { status: "CONFIRMED" } });
      return "CLEARED";
    });
  }

  async create(userId: string, input: EventCreateInput, location?: MatchLocation | null) {
    return this.db.$transaction((tx) => this.createGame(tx, userId, input, location));
  }

  async createWeekly(
    userId: string,
    input: EventCreateInput,
    later: ReadonlyArray<{ startsAt: Date; endsAt: Date | null }>,
    location?: MatchLocation | null,
  ) {
    return this.db.$transaction(async (tx) => {
      const first = await this.createGame(tx, userId, input, location);
      for (const occurrence of later) {
        await this.createGame(
          tx,
          userId,
          {
            ...input,
            // The selected referee is invited to the first game only.
            ...(input.play && {
              play: { ...input.play, refereeUsername: undefined, refereeSelf: undefined },
            }),
            startsAt: occurrence.startsAt.toISOString(),
            endsAt: occurrence.endsAt?.toISOString() ?? null,
          },
          location,
        );
      }
      return first;
    });
  }

  private async createGame(
    tx: Prisma.TransactionClient,
    userId: string,
    input: EventCreateInput,
    location?: MatchLocation | null,
  ) {
    const audience = input.type === "PLAY" ? input.play?.audience : undefined;
    if (audience && audience.kind !== "EVERYONE") {
      await requirePlayShareMembership(tx, userId, audience);
    }
    const startsAt = new Date(input.startsAt);
    if (input.type === "PLAY" && input.play?.shareToHomeNow) {
      const community = input.communityId
        ? await tx.community.findUnique({
            where: { id: input.communityId },
            select: { visibility: true },
          })
        : null;
      if (
        input.play.visibility !== "OPEN" ||
        startsAt <= new Date() ||
        (input.communityId && community?.visibility !== "PUBLIC")
      )
        throw new AppError(
          409,
          "PLAY_HOME_SHARE_UNAVAILABLE",
          "Only upcoming public games can be shared to HOOMA NOW",
        );
    }
    const endsAt = input.endsAt ? new Date(input.endsAt) : null;
    const chatWindow = eventChatWindow(startsAt, endsAt);
    const title =
      input.type === "WATCH" && input.watch?.kind === "MATCH"
        ? `${input.watch.teamOneName} vs ${input.watch.teamTwoName}`
        : input.type === "PLAY" && input.play && !input.title
          ? footballFormatLabel(input.play.format)
          : input.title;
    {
      const event = await tx.event.create({
        data: {
          communityId: input.communityId ?? null,
          placeId: input.placeId ?? null,
          pitchBookingId: input.pitchBookingId ?? null,
          createdByUserId: userId,
          type: input.type,
          title,
          description: input.description ?? null,
          startsAt,
          endsAt,
          timezone: input.timezone,
          venueName: input.type === "PLAY" ? (input.venueName ?? null) : null,
          address: input.type === "PLAY" ? (input.address ?? null) : null,
          capacity: input.capacity ?? null,
          waitlistEnabled: input.waitlistEnabled,
          entryFeeMinor: BigInt(input.entryFeeMinor),
          currency: input.currency.toUpperCase(),
        },
      });
      if (input.type === "PLAY" && input.play) {
        await tx.playEventDetails.create({
          data: {
            eventId: event.id,
            // Legacy readers still require this field; it does not assert a real surface.
            pitchType: input.play.pitchType ?? "OTHER",
            displayFrequency: input.play.displayFrequency ?? null,
            venueCountryCode: input.placeId ? null : (input.play.venueCountryCode ?? null),
            venueCity: input.placeId ? null : (input.play.venueCity ?? null),
            venueLatitude: input.play.venuePin?.latitude ?? location?.latitude ?? null,
            venueLongitude: input.play.venuePin?.longitude ?? location?.longitude ?? null,
            venuePinApproximate: !input.play.venuePin && (location?.approximate ?? false),
            ...(audience?.kind === "HOOMA" && { shareHoomaId: audience.targetId }),
            ...(audience?.kind === "ATHLETES" && { shareAthletesId: audience.targetId }),
            ...(input.play.shareToHomeNow && { homeNowShared: true }),
            pitchSurface: input.play.pitchSurface ?? null,
            ...(input.play.pitchContribution && {
              pitchContribution: input.play.pitchContribution,
            }),
            skillLevel: input.play.skillLevel,
            format: input.play.format,
            visibility: input.play.visibility,
            reconfirmationEnabled: input.play.reconfirmationEnabled,
          },
        });
        // The organiser plays too: one confirmed seat, never auto-marked attended.
        await tx.eventRsvp.create({
          data: { eventId: event.id, userId, status: "CONFIRMED" },
        });
      }
      if (input.type === "PLAY" && (input.play?.refereeSelf || input.play?.refereeUsername)) {
        if (!this.appointPlayReferee) throw new Error("Play referee appointment is unavailable");
        await this.appointPlayReferee(
          tx,
          event.id,
          userId,
          input.play.refereeSelf
            ? { mode: "SELF" }
            : { mode: "USERNAME", username: input.play.refereeUsername ?? "" },
        );
      }
      if (input.type === "WATCH" && input.watch?.kind === "MATCH") {
        await tx.watchEventDetails.create({
          data: {
            eventId: event.id,
            teamOneName: input.watch.teamOneName,
            teamOneLogoUrl: input.watch.teamOneLogoUrl ?? null,
            teamTwoName: input.watch.teamTwoName,
            teamTwoLogoUrl: input.watch.teamTwoLogoUrl ?? null,
          },
        });
      }
      if (input.type === "WATCH" && input.watch?.kind === "CULTURAL") {
        await tx.watchCulturalEventDetails.create({
          data: {
            eventId: event.id,
            culturalCategory: input.watch.culturalCategory,
            imageUrl: input.watch.imageUrl ?? null,
          },
        });
      }
      await tx.eventChatRoom.create({ data: { eventId: event.id, ...chatWindow } });
      const created = await tx.event.findUniqueOrThrow({
        where: { id: event.id },
        select: publicEventSelect,
      });
      const [cultural, cover] = await Promise.all([
        input.type === "WATCH" && input.watch?.kind === "CULTURAL"
          ? tx.watchCulturalEventDetails.findUnique({ where: { eventId: event.id } })
          : null,
        created.placeId
          ? tx.placeImage.findFirst({
              where: { placeId: created.placeId },
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
              select: { imageUrl: true },
            })
          : null,
      ]);
      return serializePublicEvent(created, cultural ?? undefined, cover?.imageUrl ?? null);
    }
  }

  async update(eventId: string, input: EventUpdateInput) {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const current = await tx.event.findUniqueOrThrow({ where: { id: eventId } });
      if (current.status !== "PUBLISHED") throw new Error("EVENT_NOT_EDITABLE");
      const currentCultural =
        current.type === "WATCH"
          ? await tx.watchCulturalEventDetails.findUnique({ where: { eventId } })
          : null;
      const currentWatchKind =
        current.type === "WATCH" ? (currentCultural ? "CULTURAL" : "MATCH") : null;
      if (input.watch && currentWatchKind && input.watch.kind !== currentWatchKind) {
        throw new Error("WATCH_EVENT_KIND_IMMUTABLE");
      }
      const startsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
      const endsAt =
        input.endsAt === undefined ? current.endsAt : input.endsAt ? new Date(input.endsAt) : null;
      if (endsAt && endsAt <= startsAt) throw new Error("EVENT_TIME_INVALID");
      const data: Prisma.EventUpdateInput = {
        ...(input.watch?.kind === "MATCH"
          ? { title: `${input.watch.teamOneName} vs ${input.watch.teamTwoName}` }
          : input.title !== undefined
            ? { title: input.title }
            : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.startsAt !== undefined ? { startsAt } : {}),
        ...(input.endsAt !== undefined ? { endsAt } : {}),
        ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        ...(current.type === "PLAY" && input.venueName !== undefined
          ? { venueName: input.venueName }
          : {}),
        ...(current.type === "PLAY" && input.address !== undefined
          ? { address: input.address }
          : {}),
        ...(input.capacity !== undefined ? { capacity: input.capacity } : {}),
        ...(input.waitlistEnabled !== undefined ? { waitlistEnabled: input.waitlistEnabled } : {}),
      };
      // An address change alone clears a manual pin; a same-value write must not fire the clearing trigger.
      const addressChanged = input.address !== undefined && input.address !== current.address;
      if (current.type === "PLAY" && !addressChanged) delete data.address;
      await tx.event.update({ where: { id: eventId }, data });
      if (current.type === "PLAY") {
        const pinInput = input.play?.venuePin;
        const pin = pinInput !== undefined ? pinInput : addressChanged ? null : undefined;
        if (pin) {
          const effectiveAddress = input.address !== undefined ? input.address : current.address;
          if (current.placeId || current.pitchBookingId) throw new Error("EVENT_VENUE_PIN_INVALID");
          if (!effectiveAddress) throw new Error("EVENT_VENUE_PIN_INVALID");
        }
        const city = current.placeId
          ? undefined
          : (input.play?.venueCity ??
            (input.play?.venueCity === null || addressChanged ? null : undefined));
        const country = current.placeId
          ? undefined
          : (input.play?.venueCountryCode ??
            (input.play?.venueCountryCode === null || addressChanged ? null : undefined));
        if (pin !== undefined || city !== undefined || country !== undefined)
          await tx.playEventDetails.update({
            where: { eventId },
            data: {
              ...(pin !== undefined && {
                venueLatitude: pin ? pin.latitude : null,
                venueLongitude: pin ? pin.longitude : null,
                venuePinApproximate: false,
              }),
              ...(city !== undefined && { venueCity: city }),
              ...(country !== undefined && { venueCountryCode: country }),
            },
          });
      }
      if (current.type === "PLAY" && input.play) {
        await tx.playEventDetails.update({
          where: { eventId },
          data: {
            ...(input.play.visibility !== undefined ? { visibility: input.play.visibility } : {}),
            ...(input.play.visibility === "PRIVATE"
              ? { shareHoomaId: null, shareAthletesId: null, homeNowShared: false }
              : {}),
            ...(input.play.reconfirmationEnabled !== undefined
              ? { reconfirmationEnabled: input.play.reconfirmationEnabled }
              : {}),
          },
        });
      }
      if (current.type === "WATCH" && input.watch?.kind === "MATCH") {
        await tx.$queryRaw`SELECT "eventId" FROM "WatchEventDetails" WHERE "eventId" = ${eventId} FOR UPDATE`;
        const existingMatch = await tx.watchEventDetails.findUnique({ where: { eventId } });
        await tx.watchEventDetails.upsert({
          where: { eventId },
          create: {
            eventId,
            teamOneName: input.watch.teamOneName,
            teamOneLogoUrl: input.watch.teamOneLogoUrl ?? null,
            teamTwoName: input.watch.teamTwoName,
            teamTwoLogoUrl: input.watch.teamTwoLogoUrl ?? null,
          },
          update: {
            teamOneName: input.watch.teamOneName,
            teamTwoName: input.watch.teamTwoName,
            ...(input.watch.teamOneLogoUrl !== undefined
              ? {
                  teamOneLogoUrl: input.watch.teamOneLogoUrl,
                  teamOneLogoMediaId: null,
                  teamOneLogoObjectKey: null,
                  teamOneLogoContentType: null,
                  teamOneLogoSizeBytes: null,
                }
              : {}),
            ...(input.watch.teamTwoLogoUrl !== undefined
              ? {
                  teamTwoLogoUrl: input.watch.teamTwoLogoUrl,
                  teamTwoLogoMediaId: null,
                  teamTwoLogoObjectKey: null,
                  teamTwoLogoContentType: null,
                  teamTwoLogoSizeBytes: null,
                }
              : {}),
          },
        });
        if (
          input.watch.teamOneLogoUrl !== undefined &&
          existingMatch?.teamOneLogoMediaId &&
          existingMatch.teamOneLogoObjectKey
        )
          await enqueueMatchLogoCleanup(
            tx,
            eventId,
            "teamOne",
            existingMatch.teamOneLogoMediaId,
            existingMatch.teamOneLogoObjectKey,
          );
        if (
          input.watch.teamTwoLogoUrl !== undefined &&
          existingMatch?.teamTwoLogoMediaId &&
          existingMatch.teamTwoLogoObjectKey
        )
          await enqueueMatchLogoCleanup(
            tx,
            eventId,
            "teamTwo",
            existingMatch.teamTwoLogoMediaId,
            existingMatch.teamTwoLogoObjectKey,
          );
      }
      if (current.type === "WATCH" && input.watch?.kind === "CULTURAL") {
        const replacesPoster = Object.prototype.hasOwnProperty.call(input.watch, "imageUrl");
        await tx.watchCulturalEventDetails.update({
          where: { eventId },
          data: {
            culturalCategory: input.watch.culturalCategory,
            ...(replacesPoster
              ? {
                  imageUrl: input.watch.imageUrl ?? null,
                  posterMediaId: null,
                  posterObjectKey: null,
                  posterContentType: null,
                  posterSizeBytes: null,
                }
              : {}),
          },
        });
        if (replacesPoster && currentCultural?.posterMediaId && currentCultural.posterObjectKey) {
          await tx.outboxEvent.create({
            data: {
              id: currentCultural.posterMediaId,
              topic: WATCH_CULTURAL_POSTER_RECONCILE_TOPIC,
              aggregateType: "WatchCulturalEventDetails",
              aggregateId: eventId,
              payload: {
                eventId,
                mediaId: currentCultural.posterMediaId,
                objectKey: currentCultural.posterObjectKey,
              },
              availableAt: new Date(),
            },
          });
        }
      }
      await tx.eventChatRoom.update({
        where: { eventId },
        data: eventChatWindow(startsAt, endsAt),
      });
      const updated = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: publicEventSelect,
      });
      const [cultural, cover] = await Promise.all([
        current.type === "WATCH"
          ? tx.watchCulturalEventDetails.findUnique({ where: { eventId } })
          : null,
        updated.placeId
          ? tx.placeImage.findFirst({
              where: { placeId: updated.placeId },
              orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
              select: { imageUrl: true },
            })
          : null,
      ]);
      return serializePublicEvent(updated, cultural ?? undefined, cover?.imageUrl ?? null);
    });
  }

  async cancel(eventId: string) {
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { status: true, officiatingMatch: { select: { kickedOffAt: true } } },
      });
      if (event.status !== "PUBLISHED" || event.officiatingMatch?.kickedOffAt)
        throw new Error("EVENT_NOT_CANCELLABLE");
      // Cancelling frees the reservation so the customer can open a new game on it.
      await tx.event.update({
        where: { id: eventId },
        data: { status: "CANCELLED", pitchBookingId: null },
      });
      await tx.eventPlayerInvite.updateMany({
        where: { eventId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: now },
      });
      // One notice per cancellation: the status guard above makes this row once-only.
      await tx.outboxEvent.create({
        data: {
          topic: EVENT_CANCELLED_NOTIFY_TOPIC,
          aggregateType: "Event",
          aggregateId: eventId,
          payload: { eventId },
          availableAt: now,
        },
      });
    });
    return { cancelled: true };
  }

  async complete(eventId: string) {
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { status: true, officiatingMatch: { select: { kickedOffAt: true } } },
      });
      if (event.status !== "PUBLISHED" || event.officiatingMatch?.kickedOffAt)
        throw new Error("EVENT_NOT_COMPLETABLE");
      await tx.event.update({ where: { id: eventId }, data: { status: "COMPLETED" } });
      await tx.eventPlayerInvite.updateMany({
        where: { eventId, status: "PENDING" },
        data: { status: "CANCELLED", respondedAt: now },
      });
    });
    return this.getPublic(eventId);
  }

  join(eventId: string, userId: string) {
    return this.db.$transaction((tx) => joinEvent(tx, eventId, userId));
  }

  async cancelRsvp(eventId: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const existing = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId } },
      });
      if (!existing || existing.status === "CANCELLED" || existing.status === "NO_SHOW")
        return { cancelled: false, promotedUserId: null };
      if (existing.status === "ATTENDED") throw new Error("RSVP_ALREADY_ATTENDED");
      await tx.eventRsvp.update({
        where: { id: existing.id },
        data: { status: "CANCELLED", waitlistSequence: null, reconfirmedAt: null },
      });
      // Leaving the match ends the lineup appointment; rejoining does not restore it.
      await tx.playEventDetails.updateMany({
        where: { eventId, lineupManagerUserId: userId },
        data: { lineupManagerUserId: null },
      });
      await tx.formationSlot.updateMany({
        where: { userId, formation: { eventId } },
        data: { userId: null },
      });
      let promotedUserId: string | null = null;
      if (existing.status === "CONFIRMED") {
        const next = await tx.eventRsvp.findFirst({
          where: { eventId, status: "WAITLISTED" },
          orderBy: [{ waitlistSequence: "asc" }, { createdAt: "asc" }],
        });
        if (next) {
          const event = await tx.event.findUniqueOrThrow({
            where: { id: eventId },
            select: { type: true, startsAt: true },
          });
          // The withdrawal is valid, but after Play kickoff it can't confirm a replacement.
          if (event.type === "PLAY" && event.startsAt <= new Date())
            return { cancelled: true, promotedUserId: null };
          await tx.eventRsvp.update({
            where: { id: next.id },
            data: { status: "CONFIRMED", waitlistSequence: null },
          });
          promotedUserId = next.userId;
          // A new row per promotion episode: a player who leaves and is promoted again is told again.
          await tx.outboxEvent.create({
            data: {
              topic: EVENT_WAITLIST_PROMOTED_NOTIFY_TOPIC,
              aggregateType: "Event",
              aggregateId: eventId,
              payload: { eventId, userId: next.userId },
            },
          });
        }
      }
      return { cancelled: true, promotedUserId };
    });
  }

  async listManagedPlayEvents(userId: string, pastBefore?: Date) {
    if (pastBefore) {
      const history = await organizerPlayHistory(this.db, userId, pastBefore, publicEventSelect);
      return history.map((event) => serializePublicEvent(event));
    }
    const rows = await this.db.event.findMany({
      where: {
        type: "PLAY",
        status: "PUBLISHED",
        OR: [
          { createdByUserId: userId },
          {
            community: {
              is: {
                memberships: {
                  some: { userId, leftAt: null, role: { in: ["FOUNDER", "COACH"] } },
                },
              },
            },
          },
        ],
      },
      orderBy: [{ startsAt: "asc" }, { id: "asc" }],
      select: publicEventSelect,
    });
    return rows.map((event) => serializePublicEvent(event));
  }

  /** Keep upcoming games uncapped; paginate across them and the same last ten past games as Play Again. */
  async listMinePlayEvents(
    userId: string,
    query: { cursor?: { startsAt: Date; id: string } | null; limit: number },
  ) {
    const now = new Date();
    const where = organizerPlayWhere(userId);
    const cursor = query.cursor;
    const rows = await this.db.$transaction(
      async (tx) => {
        const history = await organizerPlayHistory(tx, userId, now, { id: true });
        return tx.event.findMany({
          where: {
            ...where,
            AND: [
              { OR: [{ startsAt: { gt: now } }, { id: { in: history.map(({ id }) => id) } }] },
              ...(cursor
                ? [
                    {
                      OR: [
                        { startsAt: { lt: cursor.startsAt } },
                        { startsAt: cursor.startsAt, id: { lt: cursor.id } },
                      ],
                    },
                  ]
                : []),
            ],
          },
          orderBy: recentPlayOrder,
          take: query.limit + 1,
          select: publicEventSelect,
        });
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    const page = rows.slice(0, query.limit);
    const last = page.at(-1);
    return {
      items: page.map((event) => serializePublicEvent(event)),
      nextCursor:
        rows.length > query.limit && last ? `${last.startsAt.toISOString()}|${last.id}` : null,
    };
  }

  async recentPlayParticipants(
    organizerId: string,
    window: { from: Date; to: Date },
  ): Promise<PlayParticipantPerson[]> {
    const rows = await this.db.eventRsvp.findMany({
      where: {
        status: { in: ["CONFIRMED", "ATTENDED"] },
        userId: { not: organizerId },
        // Eligible people only: an account under an active ACCOUNT_DISABLED sanction is never offered.
        user: {
          sanctionsReceived: {
            none: {
              actionType: "ACCOUNT_DISABLED",
              clearedAt: null,
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            },
          },
        },
        event: {
          type: "PLAY",
          status: { in: ["PUBLISHED", "COMPLETED"] },
          startsAt: { gte: window.from, lte: window.to },
          OR: [
            { createdByUserId: organizerId },
            {
              rsvps: {
                some: { userId: organizerId, status: { in: ["CONFIRMED", "ATTENDED"] } },
              },
            },
          ],
        },
      },
      select: {
        userId: true,
        user: { select: { presentation: { select: { username: true, displayName: true } } } },
      },
      take: 500,
    });
    const people: PlayParticipantPerson[] = [];
    const seen = new Set<string>();
    for (const row of rows) {
      if (row.user.presentation && !seen.has(row.userId)) {
        seen.add(row.userId);
        people.push({
          userId: row.userId,
          username: row.user.presentation.username,
          displayName: row.user.presentation.displayName,
        });
      }
    }
    return people;
  }

  async previousPlayersForInvite(input: {
    eventId: string;
    organiserUserId: string;
    communityId: string | null;
    targetUserId?: string;
    limit: number;
  }) {
    const [rows, current, invited] = await Promise.all([
      this.db.eventRsvp.findMany({
        where: {
          status: { in: ["CONFIRMED", "ATTENDED"] },
          userId: input.targetUserId ? input.targetUserId : { not: input.organiserUserId },
          event: {
            id: { not: input.eventId },
            type: "PLAY",
            status: { not: "CANCELLED" },
            createdByUserId: input.organiserUserId,
            communityId: input.communityId,
            startsAt: { lt: new Date() },
          },
        },
        select: {
          userId: true,
          event: { select: { startsAt: true } },
          user: {
            select: {
              presentation: { select: { displayName: true, username: true, photoUrl: true } },
            },
          },
        },
      }),
      this.db.eventRsvp.findMany({
        where: { eventId: input.eventId, status: { in: ["CONFIRMED", "WAITLISTED", "ATTENDED"] } },
        select: { userId: true },
      }),
      this.db.eventPlayerInvite.findMany({
        where: { eventId: input.eventId },
        select: { targetUserId: true },
      }),
    ]);
    const excluded = new Set([
      input.organiserUserId,
      ...current.map((rsvp) => rsvp.userId),
      ...invited.map((invite) => invite.targetUserId),
    ]);
    const byUser = new Map<
      string,
      {
        userId: string;
        gamesTogether: number;
        last: number;
        presentation: (typeof rows)[number]["user"]["presentation"];
      }
    >();
    for (const row of rows) {
      if (excluded.has(row.userId)) continue;
      const entry = byUser.get(row.userId) ?? {
        userId: row.userId,
        gamesTogether: 0,
        last: 0,
        presentation: row.user.presentation,
      };
      entry.gamesTogether += 1;
      entry.last = Math.max(entry.last, row.event.startsAt.getTime());
      byUser.set(row.userId, entry);
    }
    return [...byUser.values()]
      .sort((a, b) => b.gamesTogether - a.gamesTogether || b.last - a.last)
      .slice(0, input.limit)
      .map(({ userId, gamesTogether, presentation }) => ({ userId, gamesTogether, presentation }));
  }

  upsertPlayerInvite(eventId: string, targetUserId: string, invitedByUserId: string) {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { type: true, status: true },
      });
      if (event.type !== "PLAY" || event.status !== "PUBLISHED")
        throw new Error("EVENT_INVITE_NOT_AVAILABLE");
      const rsvp = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId: targetUserId } },
        select: { status: true },
      });
      if (rsvp && ["CONFIRMED", "WAITLISTED", "ATTENDED"].includes(rsvp.status))
        throw new Error("EVENT_INVITE_ALREADY_JOINED");
      const previous = await tx.eventPlayerInvite.findUnique({
        where: { eventId_targetUserId: { eventId, targetUserId } },
        select: { status: true },
      });
      // Notify a new or re-opened invitation only; pressing Invite again on a pending one is silent.
      if (previous?.status !== "PENDING") {
        await tx.outboxEvent.create({
          data: {
            topic: EVENT_INVITATION_NOTIFY_TOPIC,
            aggregateType: "Event",
            aggregateId: eventId,
            payload: { eventId, userId: targetUserId, invitedByUserId },
          },
        });
      }
      return tx.eventPlayerInvite.upsert({
        where: { eventId_targetUserId: { eventId, targetUserId } },
        create: { eventId, targetUserId, invitedByUserId },
        update: {
          invitedByUserId,
          status: "PENDING",
          respondedAt: null,
          createdAt: new Date(),
        },
        include: {
          event: {
            select: {
              id: true,
              title: true,
              startsAt: true,
              timezone: true,
              venueName: true,
              address: true,
            },
          },
        },
      });
    });
  }

  listIncomingPlayerInvites(targetUserId: string) {
    return this.db.eventPlayerInvite.findMany({
      where: {
        targetUserId,
        status: "PENDING",
        event: { type: "PLAY", status: "PUBLISHED" },
      },
      include: {
        event: {
          select: {
            id: true,
            title: true,
            startsAt: true,
            timezone: true,
            venueName: true,
            address: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });
  }

  listPendingPlayerInvitesForManager(userId: string) {
    return this.db.eventPlayerInvite.findMany({
      where: {
        status: "PENDING",
        event: {
          type: "PLAY",
          status: "PUBLISHED",
          OR: [
            { createdByUserId: userId },
            {
              community: {
                is: {
                  memberships: {
                    some: { userId, leftAt: null, role: { in: ["FOUNDER", "COACH"] } },
                  },
                },
              },
            },
          ],
        },
      },
      select: playerInviteSelect,
      orderBy: { createdAt: "desc" },
    });
  }

  getPlayerInviteForTarget(inviteId: string, targetUserId: string) {
    return this.db.eventPlayerInvite.findFirst({
      where: { id: inviteId, targetUserId },
      select: playerInviteSelect,
    });
  }

  acceptPlayerInvite(inviteId: string, targetUserId: string) {
    return this.db.$transaction(async (tx) => {
      const invite = await tx.eventPlayerInvite.findFirst({
        where: { id: inviteId, targetUserId, status: "PENDING" },
        select: { eventId: true },
      });
      if (!invite) return null;
      const rsvp = await joinEvent(tx, invite.eventId, targetUserId);
      const changed = await tx.eventPlayerInvite.updateMany({
        where: { id: inviteId, targetUserId, status: "PENDING" },
        data: { status: "ACCEPTED", respondedAt: new Date() },
      });
      if (changed.count !== 1) throw new Error("EVENT_INVITE_STATE_CHANGED");
      const accepted = await tx.eventPlayerInvite.findUniqueOrThrow({
        where: { id: inviteId },
        include: {
          event: {
            select: {
              id: true,
              title: true,
              startsAt: true,
              timezone: true,
              venueName: true,
              address: true,
            },
          },
        },
      });
      return { invite: accepted, rsvp };
    });
  }

  async declinePlayerInvite(inviteId: string, targetUserId: string) {
    return this.db.$transaction(async (tx) => {
      const changed = await tx.eventPlayerInvite.updateMany({
        where: { id: inviteId, targetUserId, status: "PENDING" },
        data: { status: "DECLINED", respondedAt: new Date() },
      });
      if (changed.count !== 1) return null;
      return tx.eventPlayerInvite.findUnique({
        where: { id: inviteId },
        include: {
          event: {
            select: {
              id: true,
              title: true,
              startsAt: true,
              timezone: true,
              venueName: true,
              address: true,
            },
          },
        },
      });
    });
  }

  /** Saving the current lineup again returns it; only a changed lineup adds a record. */
  createFormation(
    userId: string,
    eventId: string,
    input: EventFormationInput,
    asLineupManager: boolean,
  ): Promise<FormationSaveOutcome> {
    const include = {
      slots: { orderBy: [{ team: "asc" }, { position: "asc" }] },
    } satisfies Prisma.FormationInclude;
    const { baseRecordId, ...lineup } = input;
    return this.db.$transaction(async (tx): Promise<FormationSaveOutcome> => {
      await lockEvent(tx, eventId);
      if (asLineupManager && !(await isActingLineupManager(tx, eventId, userId)))
        return { refused: "FORBIDDEN" };
      const joined = new Set(
        (
          await tx.eventRsvp.findMany({
            where: { eventId, status: { in: ["CONFIRMED", "ATTENDED"] } },
            select: { userId: true },
          })
        ).map((row) => row.userId),
      );
      if (lineup.slots.some((slot) => slot.userId && !joined.has(slot.userId)))
        return { refused: "PLAYER_NOT_JOINED" };
      const current = await tx.formation.findFirst({
        where: { eventId },
        include,
        orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
      });
      if (current && formationFingerprint(current) === formationFingerprint(lineup))
        return { record: current };
      // Without a base record a save may only replace the saver's own lineup.
      const stale =
        baseRecordId === undefined
          ? asLineupManager || (current !== null && current.createdByUserId !== userId)
          : baseRecordId !== (current?.id ?? null);
      if (stale) return { refused: "STALE" };
      const record = await tx.formation.create({
        data: {
          eventId,
          createdByUserId: userId,
          name: lineup.name,
          format: lineup.format,
          published: lineup.published,
          slots: { create: lineup.slots.map((slot) => ({ ...slot, userId: slot.userId ?? null })) },
        },
        include,
      });
      return { record };
    });
  }

  async lineupManager(eventId: string): Promise<string | null> {
    const details = await this.db.playEventDetails.findUnique({
      where: { eventId },
      select: { lineupManagerUserId: true },
    });
    return details?.lineupManagerUserId ?? null;
  }

  appointLineupManager(eventId: string, userId: string): Promise<boolean> {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      if (!(await isJoinedPlayer(tx, eventId, userId))) return false;
      await tx.playEventDetails.update({
        where: { eventId },
        data: { lineupManagerUserId: userId },
      });
      return true;
    });
  }

  async removeLineupManager(eventId: string): Promise<void> {
    await this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      await tx.playEventDetails.updateMany({
        where: { eventId },
        data: { lineupManagerUserId: null },
      });
    });
  }

  async canViewMemberContent(eventId: string, userId: string): Promise<boolean> {
    return (await this.whistleContexts(userId, [eventId])).length !== 0;
  }

  whistleContexts(userId: string, ids?: string[], publishedOnly = false) {
    return this.db.event.findMany({
      where: {
        ...(ids ? { id: { in: ids } } : {}),
        ...(publishedOnly ? { status: "PUBLISHED" } : {}),
        OR: [
          { createdByUserId: userId },
          {
            community: {
              is: {
                memberships: {
                  some: { userId, leftAt: null, role: { in: ["FOUNDER", "COACH"] } },
                },
              },
            },
          },
          {
            rsvps: { some: { userId, status: { in: ["CONFIRMED", "WAITLISTED", "ATTENDED"] } } },
          },
        ],
      },
      select: { id: true, title: true, type: true, status: true },
    });
  }

  latestFormation(eventId: string, includeDrafts: boolean) {
    return this.db.formation.findFirst({
      where: { eventId, ...(includeDrafts ? {} : { published: true }) },
      select: {
        id: true,
        name: true,
        published: true,
        format: true,
        slots: {
          orderBy: [{ team: "asc" }, { position: "asc" }],
          select: { team: true, position: true, label: true, x: true, y: true, userId: true },
        },
      },
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    });
  }

  listFormations(eventId: string, includeDrafts: boolean) {
    return this.db.formation.findMany({
      where: { eventId, ...(includeDrafts ? {} : { published: true }) },
      include: { slots: { orderBy: [{ team: "asc" }, { position: "asc" }] } },
      orderBy: { createdAt: "desc" },
    });
  }

  async checkIn(
    eventId: string,
    userId: string,
    latitude?: number | null,
    longitude?: number | null,
  ) {
    return this.db.$transaction(async (tx) => {
      await lockEvent(tx, eventId);
      const event = await tx.event.findUniqueOrThrow({
        where: { id: eventId },
        select: { type: true, status: true, startsAt: true, createdByUserId: true },
      });
      // On a Play game only the organiser records who came; a player never self-marks attendance.
      if (event.type === "PLAY") throw new Error("EVENT_CHECK_IN_ORGANIZER_ONLY");
      if (event.createdByUserId === userId)
        throw new Error("EVENT_CREATOR_PARTICIPATION_FORBIDDEN");
      if (event.status !== "PUBLISHED") throw new Error("EVENT_NOT_ACTIVE");
      const checkedInAt = new Date();
      if (checkedInAt < eventCheckInOpensAt(event.startsAt))
        throw new Error("EVENT_CHECK_IN_NOT_OPEN");
      const rsvp = await tx.eventRsvp.findUnique({
        where: { eventId_userId: { eventId, userId } },
        select: { status: true, checkedInAt: true },
      });
      if (!rsvp || !["CONFIRMED", "ATTENDED"].includes(rsvp.status))
        throw new Error("EVENT_CHECK_IN_REQUIRES_CONFIRMED_RSVP");
      if (rsvp.status === "ATTENDED") {
        const existing = await tx.eventCheckIn.findUnique({
          where: { eventId_userId: { eventId, userId } },
          select: { createdAt: true },
        });
        return {
          checkedIn: true,
          checkedInAt: rsvp.checkedInAt ?? existing?.createdAt ?? null,
        };
      }
      await tx.eventCheckIn.create({
        data: {
          eventId,
          userId,
          latitude: latitude ?? null,
          longitude: longitude ?? null,
          createdAt: checkedInAt,
        },
      });
      await tx.eventRsvp.update({
        where: { eventId_userId: { eventId, userId } },
        data: { status: "ATTENDED", checkedInAt },
      });
      return { checkedIn: true, checkedInAt };
    });
  }

  async listChat(eventId: string, userId: string) {
    if (!(await this.canViewMemberContent(eventId, userId))) return null;
    const room = await this.db.eventChatRoom.findUnique({ where: { eventId } });
    if (!room) return null;
    const now = new Date();
    if (now < room.opensAt || now >= room.closesAt) return null;
    const messages = await this.db.eventChatMessage.findMany({
      where: { roomId: room.id, expiresAt: { gt: now } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: 200,
      include: chatAuthor,
    });
    return messages.map((message) => ({ ...message, isMine: message.userId === userId }));
  }

  async postChat(eventId: string, userId: string, body: string) {
    if (!(await this.canViewMemberContent(eventId, userId))) return null;
    const room = await this.db.eventChatRoom.findUnique({ where: { eventId } });
    if (!room) return null;
    const now = new Date();
    if (now < room.opensAt || now >= room.closesAt) return null;
    const message = await this.db.eventChatMessage.create({
      data: { roomId: room.id, userId, body, expiresAt: room.closesAt },
      include: chatAuthor,
    });
    return { ...message, isMine: true };
  }

  private async serializePage(rows: PublicEventRow[], limit: number, includeCultural: boolean) {
    const pageRows = rows.slice(0, limit);
    const culturalByEvent = await readWatchCulturalDetails(
      this.db,
      includeCultural ? pageRows.filter(({ type }) => type === "WATCH").map(({ id }) => id) : [],
    );
    const placeIds = [
      ...new Set(pageRows.map((event) => event.placeId).filter((id): id is string => Boolean(id))),
    ];
    const coverByPlace = await this.placeCovers(placeIds);
    return {
      items: pageRows.map((event) =>
        serializePublicEvent(
          event,
          culturalByEvent.get(event.id),
          event.placeId ? (coverByPlace.get(event.placeId) ?? null) : null,
        ),
      ),
      nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null,
    };
  }

  private async placeCovers(placeIds: string[], place?: Prisma.PlaceWhereInput) {
    const covers = new Map<string, string>();
    if (!placeIds.length) return covers;
    const images = await this.db.placeImage.findMany({
      where: { placeId: { in: placeIds }, ...(place ? { place } : {}) },
      orderBy: [{ placeId: "asc" }, { sortOrder: "asc" }, { id: "asc" }],
      select: { placeId: true, imageUrl: true },
    });
    for (const image of images) {
      if (!covers.has(image.placeId)) covers.set(image.placeId, image.imageUrl);
    }
    return covers;
  }
}

async function joinEvent(
  tx: Prisma.TransactionClient,
  eventId: string,
  userId: string,
): Promise<{ status: "CONFIRMED" | "WAITLISTED" }> {
  await lockEvent(tx, eventId);
  const event = await tx.event.findUniqueOrThrow({
    where: { id: eventId },
    select: {
      status: true,
      type: true,
      startsAt: true,
      capacity: true,
      waitlistEnabled: true,
      createdByUserId: true,
    },
  });
  if (event.status !== "PUBLISHED") throw new Error("EVENT_NOT_ACTIVE");
  if (event.createdByUserId === userId) throw new Error("EVENT_CREATOR_PARTICIPATION_FORBIDDEN");
  const existing = await tx.eventRsvp.findUnique({
    where: { eventId_userId: { eventId, userId } },
    select: { status: true },
  });
  // An organiser-recorded no-show stays until the organiser corrects it; the player cannot rejoin over it.
  if (existing?.status === "NO_SHOW") throw new Error("EVENT_NOT_ACTIVE");
  if (existing?.status === "CONFIRMED" || existing?.status === "ATTENDED") {
    return { status: "CONFIRMED" };
  }
  if (existing?.status === "WAITLISTED") return { status: "WAITLISTED" };
  if (event.type === "PLAY" && event.startsAt <= new Date()) throw new Error("EVENT_NOT_ACTIVE");
  const confirmed = await tx.eventRsvp.count({ where: { eventId, ...occupiedRsvpWhere } });
  const hasSeat = event.capacity === null || confirmed < event.capacity;
  if (!hasSeat && !event.waitlistEnabled) throw new Error("EVENT_FULL");
  if (hasSeat) {
    await tx.eventRsvp.upsert({
      where: { eventId_userId: { eventId, userId } },
      create: { eventId, userId, status: "CONFIRMED" },
      update: {
        status: "CONFIRMED",
        waitlistSequence: null,
        checkedInAt: null,
        reconfirmedAt: null,
      },
    });
    return { status: "CONFIRMED" };
  }
  const aggregate = await tx.eventRsvp.aggregate({
    where: { eventId, status: "WAITLISTED" },
    _max: { waitlistSequence: true },
  });
  const waitlistSequence = (aggregate._max.waitlistSequence ?? 0n) + 1n;
  await tx.eventRsvp.upsert({
    where: { eventId_userId: { eventId, userId } },
    create: { eventId, userId, status: "WAITLISTED", waitlistSequence },
    update: { status: "WAITLISTED", waitlistSequence, checkedInAt: null, reconfirmedAt: null },
  });
  return { status: "WAITLISTED" };
}

/** Everything a save can change, independent of slot order. */
function formationFingerprint(formation: {
  name: string;
  format: string;
  published: boolean;
  slots: readonly {
    team: string;
    position: string;
    label: string;
    x: number;
    y: number;
    userId?: string | null | undefined;
  }[];
}): string {
  const slots = formation.slots
    .map((slot) =>
      JSON.stringify([slot.team, slot.position, slot.label, slot.x, slot.y, slot.userId ?? null]),
    )
    .sort();
  return JSON.stringify([formation.name, formation.format, formation.published, slots]);
}

/** A confirmed or attended player of a published game, other than its organizer. */
async function isJoinedPlayer(
  tx: Prisma.TransactionClient,
  eventId: string,
  userId: string,
): Promise<boolean> {
  return Boolean(
    await tx.eventRsvp.findFirst({
      where: {
        eventId,
        userId,
        status: { in: ["CONFIRMED", "ATTENDED"] },
        event: { type: "PLAY", status: "PUBLISHED", createdByUserId: { not: userId } },
      },
      select: { id: true },
    }),
  );
}

async function isActingLineupManager(
  tx: Prisma.TransactionClient,
  eventId: string,
  userId: string,
): Promise<boolean> {
  const details = await tx.playEventDetails.findUnique({
    where: { eventId },
    select: { lineupManagerUserId: true },
  });
  return details?.lineupManagerUserId === userId && (await isJoinedPlayer(tx, eventId, userId));
}

async function lockEvent(tx: Prisma.TransactionClient, eventId: string): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(
    Prisma.sql`SELECT id FROM "Event" WHERE id = ${eventId} FOR UPDATE`,
  );
  if (rows.length === 0) throw new Error("EVENT_NOT_FOUND");
}

async function enqueueMatchLogoCleanup(
  tx: Prisma.TransactionClient,
  eventId: string,
  slot: "teamOne" | "teamTwo",
  mediaId: string,
  objectKey: string,
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      id: mediaId,
      topic: WATCH_MATCH_LOGO_RECONCILE_TOPIC,
      aggregateType: "WatchEventDetails",
      aggregateId: eventId,
      payload: { eventId, slot, mediaId, objectKey },
      availableAt: new Date(),
    },
  });
}

function serializePublicEvent(
  event: PublicEventRow,
  cultural?: CulturalDetails,
  canonicalPlaceImageUrl: string | null = null,
) {
  const publishedByVerifiedPlaceOwner = Boolean(
    event.place?.ownerships.some((ownership) => ownership.userId === event.createdByUserId),
  );
  const place = event.place
    ? {
        ...Object.fromEntries(
          Object.entries(event.place).filter(
            ([key]) => key !== "ownerships" && key !== "archivedAt",
          ),
        ),
        imageUrl: canonicalPlaceImageUrl,
      }
    : null;
  const watchDetails = cultural
    ? {
        kind: "CULTURAL" as const,
        culturalCategory: cultural.culturalCategory,
        imageUrl: cultural.imageUrl,
      }
    : event.watchDetails
      ? {
          eventId: event.watchDetails.eventId,
          kind: "MATCH" as const,
          teamOneName: event.watchDetails.teamOneName,
          teamOneLogoUrl: event.watchDetails.teamOneLogoUrl,
          teamTwoName: event.watchDetails.teamTwoName,
          teamTwoLogoUrl: event.watchDetails.teamTwoLogoUrl,
        }
      : null;
  const output = {
    ...event,
    playDetails: event.playDetails
      ? {
          eventId: event.playDetails.eventId,
          pitchType: event.playDetails.pitchType,
          displayFrequency: event.playDetails.displayFrequency,
          pitchSurface: event.playDetails.pitchSurface,
          venueCountryCode: event.placeId
            ? (event.place?.countryCode ?? null)
            : event.playDetails.venueCountryCode,
          venueCity: event.placeId ? (event.place?.city ?? null) : event.playDetails.venueCity,
          skillLevel: event.playDetails.skillLevel,
          format: event.playDetails.format,
          visibility: event.playDetails.visibility,
          reconfirmationEnabled: event.playDetails.reconfirmationEnabled,
          pitchContribution:
            playPitchContributionSchema.safeParse(event.playDetails.pitchContribution).data ?? null,
        }
      : null,
    place,
    watchDetails,
    publisherAuthority:
      event.place === null
        ? null
        : publishedByVerifiedPlaceOwner
          ? "VERIFIED_PLACE_OWNER"
          : "COMMUNITY_PUBLISHER",
  };
  delete (output as { createdByUserId?: string }).createdByUserId;
  return JSON.parse(
    JSON.stringify(output, (_key, value) => (typeof value === "bigint" ? value.toString() : value)),
  );
}
