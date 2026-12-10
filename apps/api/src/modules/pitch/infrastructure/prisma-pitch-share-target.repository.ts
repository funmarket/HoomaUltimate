import type {
  PitchGroupBookingCard,
  PitchProposalRsvpStatus,
  PitchShareTarget,
} from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import { enqueuePitchShareTargetNotices } from "./pitch-share-target-notice.js";
import type { PitchPlayLinkReader } from "../application/pitch-play-link.reader.js";
import { canJoinFromPitchShare, pitchShareState } from "@hooma/domain/pitch";
import type {
  PitchProposalFacts,
  PitchShareTargetBooking,
  PitchShareTargetRepository,
} from "../application/pitch-share-target.repository.js";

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
      where: {
        targetType,
        targetId,
        booking: { status: "ACTIVE", endsAt: { gt: now } },
      },
      orderBy: [
        { pinnedAt: { sort: "desc", nulls: "last" } },
        { booking: { startsAt: "asc" } },
        { id: "asc" },
      ],
      take: limit,
      select: {
        id: true,
        pinnedAt: true,
        promotedEntryId: true,
        rsvps: { select: { userId: true, status: true } },
        createdBy: { select: { presentation: { select: { username: true, displayName: true } } } },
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
      },
    });
    const links = await this.playLinks.findLinks(rows.map((row) => row.booking.id));
    return rows.map(({ id, pinnedAt, promotedEntryId, rsvps, createdBy, booking }) => {
      const place = booking.resource.pitchCapability.place;
      const link = links.get(booking.id);
      return {
        cardId: id,
        state: pitchShareState(booking),
        canJoin: canJoinFromPitchShare(booking, now),
        startsAt: booking.startsAt.toISOString(),
        endsAt: booking.endsAt.toISOString(),
        timeZone: place.timezone,
        placeId: place.id,
        placeName: place.name,
        city: place.city,
        fieldName: booking.resource.name,
        format: booking.resource.format,
        playEventId: link?.status === "PUBLISHED" ? link.eventId : null,
        pinned: pinnedAt !== null,
        proposal:
          targetType === "ATHLETES"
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
        sharedBy: {
          username: createdBy.presentation?.username ?? "",
          displayName: createdBy.presentation?.displayName ?? "",
        },
      };
    });
  }
}
