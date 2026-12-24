import type {
  PitchBoardBookingCard,
  PitchBoardTargetType,
  PitchGroupBookingCard,
  PitchProposalRsvpStatus,
  PitchShareTarget,
} from "@hooma/contracts/pitch";
import type { Prisma, PrismaClient } from "@hooma/database";
import { normalizeExternalPlaceImageUrl } from "../../places/boundary/external-place-image-url.js";
import { enqueuePitchShareTargetNotices } from "./pitch-share-target-notice.js";
import type { PitchPlayLinkReader } from "../application/pitch-play-link.reader.js";
import { canJoinFromPitchShare, pitchShareState } from "@hooma/domain/pitch";
import type {
  PitchProposalFacts,
  PitchShareTargetBooking,
  PitchShareTargetRepository,
} from "../application/pitch-share-target.repository.js";

const groupCardSelect = {
  id: true,
  promotedEntryId: true,
  rsvps: { select: { userId: true, status: true } },
  booking: {
    select: {
      id: true,
      status: true,
      confirmedAt: true,
      startsAt: true,
      endsAt: true,
      resource: {
        select: {
          name: true,
          format: true,
          pitchCapability: {
            select: {
              place: { select: { id: true, name: true, city: true, timezone: true } },
            },
          },
        },
      },
    },
  },
} satisfies Prisma.PitchBookingShareTargetSelect;

type GroupCardRow = Prisma.PitchBookingShareTargetGetPayload<{ select: typeof groupCardSelect }>;

const chronologicalOrder = [
  { booking: { startsAt: "asc" } },
  { id: "asc" },
] satisfies Prisma.PitchBookingShareTargetOrderByWithRelationInput[];

function liveCardsWhere(targetType: PitchShareTarget["targetType"], targetId: string, now: Date) {
  return {
    targetType,
    targetId,
    booking: { status: "ACTIVE", endsAt: { gt: now } },
  } satisfies Prisma.PitchBookingShareTargetWhereInput;
}

function groupCardFacts(
  { id, promotedEntryId, rsvps, booking }: GroupCardRow,
  isAthletes: boolean,
  viewerUserId: string,
  canPromote: boolean,
) {
  const place = booking.resource.pitchCapability.place;
  return {
    cardId: id,
    startsAt: booking.startsAt.toISOString(),
    endsAt: booking.endsAt.toISOString(),
    timeZone: place.timezone,
    placeId: place.id,
    placeName: place.name,
    fieldName: booking.resource.name,
    format: booking.resource.format,
    proposal: isAthletes
      ? {
          counts: {
            going: rsvps.filter((row) => row.status === "GOING").length,
            maybe: rsvps.filter((row) => row.status === "MAYBE").length,
            notGoing: rsvps.filter((row) => row.status === "NOT_GOING").length,
          },
          myStatus: rsvps.find((row) => row.userId === viewerUserId)?.status ?? null,
          promotedEntryId,
          canPromote: canPromote && promotedEntryId === null,
        }
      : null,
  };
}

export class PrismaPitchShareTargetRepository implements PitchShareTargetRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly playLinks: PitchPlayLinkReader,
  ) {}

  findBooking(bookingId: string): Promise<PitchShareTargetBooking | null> {
    return this.db.pitchBooking.findUnique({
      where: { id: bookingId },
      select: { bookedByUserId: true, status: true },
    });
  }

  async addTarget(input: {
    bookingId: string;
    userId: string;
    target: PitchShareTarget;
  }): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const key = {
        bookingId: input.bookingId,
        targetType: input.target.targetType,
        targetId: input.target.targetId,
      };
      const existing = await tx.pitchBookingShareTarget.findUnique({
        where: { bookingId_targetType_targetId: key },
        select: { id: true },
      });
      if (existing) return;
      const created = await tx.pitchBookingShareTarget.create({
        data: { ...key, createdByUserId: input.userId },
        select: { id: true },
      });
      // Members hear about a game only once the venue has confirmed it (see confirm in the
      // lifecycle repository for a share made earlier).
      const confirmed = await tx.pitchBooking.count({
        where: { id: input.bookingId, status: "ACTIVE", confirmedAt: { not: null } },
      });
      if (confirmed) {
        await enqueuePitchShareTargetNotices(tx, [
          { shareTargetId: created.id, actorUserId: input.userId, ...input.target },
        ]);
      }
    });
  }

  async removeTarget(bookingId: string, target: PitchShareTarget): Promise<void> {
    await this.db.pitchBookingShareTarget.deleteMany({
      where: { bookingId, targetType: target.targetType, targetId: target.targetId },
    });
  }

  async listTargets(bookingId: string): Promise<PitchShareTarget[]> {
    return this.db.pitchBookingShareTarget.findMany({
      where: { bookingId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { targetType: true, targetId: true },
    });
  }

  async pinCard(input: {
    cardId: string;
    targetType: PitchShareTarget["targetType"];
    targetId: string;
    now: Date;
    limit: number;
  }): Promise<"PINNED" | "LIMIT" | "NOT_FOUND"> {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pitch-pin:${input.targetType}:${input.targetId}`}))`;
      const live = {
        targetType: input.targetType,
        targetId: input.targetId,
        booking: { status: "ACTIVE" as const, endsAt: { gt: input.now } },
      };
      const card = await tx.pitchBookingShareTarget.findFirst({
        where: { id: input.cardId, ...live },
        select: { pinnedAt: true },
      });
      if (!card) return "NOT_FOUND";
      if (card.pinnedAt) return "PINNED";
      const pinned = await tx.pitchBookingShareTarget.count({
        where: { ...live, pinnedAt: { not: null } },
      });
      if (pinned >= input.limit) return "LIMIT";
      await tx.pitchBookingShareTarget.update({
        where: { id: input.cardId },
        data: { pinnedAt: input.now },
      });
      return "PINNED";
    });
  }

  async unpinCard(
    cardId: string,
    targetType: PitchShareTarget["targetType"],
    targetId: string,
  ): Promise<void> {
    await this.db.pitchBookingShareTarget.updateMany({
      where: { id: cardId, targetType, targetId },
      data: { pinnedAt: null },
    });
  }

  async setProposalRsvp(input: {
    cardId: string;
    athletesId: string;
    userId: string;
    status: PitchProposalRsvpStatus;
    now: Date;
  }): Promise<"SET" | "NOT_FOUND" | "PROMOTED"> {
    const card = await this.db.pitchBookingShareTarget.findFirst({
      where: {
        id: input.cardId,
        targetType: "ATHLETES",
        targetId: input.athletesId,
        booking: { status: "ACTIVE", endsAt: { gt: input.now } },
      },
      select: { promotedEntryId: true },
    });
    if (!card) return "NOT_FOUND";
    if (card.promotedEntryId) return "PROMOTED";
    await this.db.pitchShareTargetRsvp.upsert({
      where: { shareTargetId_userId: { shareTargetId: input.cardId, userId: input.userId } },
      create: { shareTargetId: input.cardId, userId: input.userId, status: input.status },
      update: { status: input.status },
    });
    return "SET";
  }

  async promoteProposal(input: {
    cardId: string;
    athletesId: string;
    now: Date;
    createEntry: (facts: PitchProposalFacts) => Promise<string>;
  }): Promise<{ kind: "PROMOTED" | "ALREADY"; entryId: string } | null> {
    return this.db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`pitch-promote:${input.cardId}`}))`;
        const card = await tx.pitchBookingShareTarget.findFirst({
          where: {
            id: input.cardId,
            targetType: "ATHLETES",
            targetId: input.athletesId,
            booking: { status: "ACTIVE", endsAt: { gt: input.now } },
          },
          select: {
            promotedEntryId: true,
            booking: {
              select: {
                startsAt: true,
                endsAt: true,
                resource: {
                  select: {
                    name: true,
                    format: true,
                    pitchCapability: {
                      select: {
                        place: {
                          select: {
                            name: true,
                            address: true,
                            city: true,
                            timezone: true,
                            latitude: true,
                            longitude: true,
                          },
                        },
                      },
                    },
                  },
                },
              },
            },
          },
        });
        if (!card) return null;
        if (card.promotedEntryId)
          return { kind: "ALREADY" as const, entryId: card.promotedEntryId };
        const place = card.booking.resource.pitchCapability.place;
        const entryId = await input.createEntry({
          placeName: place.name,
          address: place.address,
          city: place.city,
          latitude: place.latitude === null ? null : Number(place.latitude),
          longitude: place.longitude === null ? null : Number(place.longitude),
          fieldName: card.booking.resource.name,
          format: card.booking.resource.format,
          startsAt: card.booking.startsAt,
          endsAt: card.booking.endsAt,
          timezone: place.timezone,
        });
        await tx.pitchBookingShareTarget.update({
          where: { id: input.cardId },
          data: { promotedEntryId: entryId },
        });
        return { kind: "PROMOTED" as const, entryId };
      },
      { timeout: 20_000 },
    );
  }

  async isPromotedEntry(entryId: string): Promise<boolean> {
    return (
      (await this.db.pitchBookingShareTarget.count({ where: { promotedEntryId: entryId } })) > 0
    );
  }

  async listCards(
    targetType: PitchShareTarget["targetType"],
    targetId: string,
    now: Date,
    limit: number,
    viewerUserId: string,
    canPromote: boolean,
  ): Promise<PitchGroupBookingCard[]> {
    const rows = await this.db.pitchBookingShareTarget.findMany({
      where: liveCardsWhere(targetType, targetId, now),
      orderBy: [{ pinnedAt: { sort: "desc", nulls: "last" } }, ...chronologicalOrder],
      take: limit,
      select: {
        ...groupCardSelect,
        pinnedAt: true,
        createdBy: { select: { presentation: { select: { username: true, displayName: true } } } },
      },
    });
    const links = await this.playLinks.findLinks(rows.map((row) => row.booking.id));
    return rows.map((row) => {
      const { booking, pinnedAt, createdBy } = row;
      const link = links.get(booking.id);
      return {
        ...groupCardFacts(row, targetType === "ATHLETES", viewerUserId, canPromote),
        state: pitchShareState(booking),
        canJoin: canJoinFromPitchShare(booking, now),
        city: booking.resource.pitchCapability.place.city,
        playEventId: link?.status === "PUBLISHED" ? link.eventId : null,
        pinned: pinnedAt !== null,
        sharedBy: {
          username: createdBy.presentation?.username ?? "",
          displayName: createdBy.presentation?.displayName ?? "",
        },
      };
    });
  }

  async listBoardCards(
    targetType: PitchBoardTargetType,
    targetId: string,
    now: Date,
    limit: number,
    viewerUserId: string,
    canPromote: boolean,
  ): Promise<Array<{ bookingKey: string; card: PitchBoardBookingCard }>> {
    const eligible = liveCardsWhere(targetType, targetId, now);
    const rows = await this.db.pitchBookingShareTarget.findMany({
      where: { ...eligible, booking: { ...eligible.booking, startsAt: { gt: now } } },
      orderBy: chronologicalOrder,
      take: limit,
      select: groupCardSelect,
    });
    if (!rows.length) return [];

    const placeIds = [
      ...new Set(rows.map(({ booking }) => booking.resource.pitchCapability.place.id)),
    ];
    const [links, places] = await Promise.all([
      this.playLinks.findLinks(
        rows.map(({ booking }) => booking.id),
        { openPublishedOnly: true },
      ),
      this.db.place.findMany({
        where: {
          id: { in: placeIds },
          moderationStatus: "APPROVED",
          archivedAt: null,
          capabilities: { some: { kind: "PITCH", status: "APPROVED" } },
        },
        select: {
          id: true,
          images: {
            orderBy: [{ sortOrder: "asc" }, { id: "asc" }],
            take: 1,
            select: { imageUrl: true },
          },
        },
      }),
    ]);
    const covers = new Map(places.map(({ id, images }) => [id, images[0]?.imageUrl]));

    return rows.flatMap((row) => {
      const state = pitchShareState(row.booking);
      if (state === "CANCELLED" || state === "COMPLETED") return [];

      const facts = groupCardFacts(row, targetType === "ATHLETES", viewerUserId, canPromote);
      const cover = covers.get(facts.placeId);
      return [
        {
          bookingKey: row.booking.id,
          card: {
            ...facts,
            state,
            playEventId: links.get(row.booking.id)?.eventId ?? null,
            coverUrl: cover ? normalizeExternalPlaceImageUrl(cover) : null,
          },
        },
      ];
    });
  }
}
