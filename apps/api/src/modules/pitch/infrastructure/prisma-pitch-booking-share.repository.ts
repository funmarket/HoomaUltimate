import type { PrismaClient } from "@hooma/database";
import {
  canCreatePitchBookingShare,
  canJoinFromPitchShare,
  pitchShareState,
} from "@hooma/domain/pitch";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type { PitchPlayLinkReader } from "../application/pitch-play-link.reader.js";
import type {
  PitchBookingShareRepository,
  PitchShareCreateOutcome,
} from "../application/pitch-booking-share.repository.js";

export class PrismaPitchBookingShareRepository implements PitchBookingShareRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
    private readonly playLinks: PitchPlayLinkReader,
  ) {}

  async createShare(input: {
    bookingId: string;
    userId: string;
    tokenHash: string;
  }): Promise<PitchShareCreateOutcome> {
    return this.db.$transaction(async (tx) => {
      const booking = await tx.pitchBooking.findUnique({
        where: { id: input.bookingId },
        select: { id: true, status: true, bookedByUserId: true },
      });
      if (!booking || booking.bookedByUserId !== input.userId) return { kind: "NOT_FOUND" };
      if (!canCreatePitchBookingShare(booking, input.userId)) return { kind: "NOT_SHAREABLE" };
      const now = new Date();
      await tx.pitchBookingShare.updateMany({
        where: { bookingId: booking.id, revokedAt: null },
        data: { revokedAt: now },
      });
      const share = await tx.pitchBookingShare.create({
        data: { bookingId: booking.id, createdByUserId: input.userId, tokenHash: input.tokenHash },
        select: { id: true },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: input.userId,
          action: "pitch.booking.share.created",
          entityType: "PitchBookingShare",
          entityId: share.id,
          metadata: { bookingId: booking.id },
        },
        tx,
      );
      return { kind: "CREATED" };
    });
  }

  async revokeShares(bookingId: string, userId: string) {
    return this.db.$transaction(async (tx) => {
      const booking = await tx.pitchBooking.findUnique({
        where: { id: bookingId },
        select: { id: true, bookedByUserId: true },
      });
      if (!booking || booking.bookedByUserId !== userId) return { kind: "NOT_FOUND" as const };
      const revoked = await tx.pitchBookingShare.updateMany({
        where: { bookingId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      if (revoked.count > 0)
        await this.auditWriter.writeInTransaction(
          {
            actorUserId: userId,
            action: "pitch.booking.share.revoked",
            entityType: "PitchBooking",
            entityId: bookingId,
            metadata: { revoked: revoked.count },
          },
          tx,
        );
      return { kind: "DONE" as const };
    });
  }

  async hasActiveShare(bookingId: string, userId: string): Promise<boolean | null> {
    const booking = await this.db.pitchBooking.findUnique({
      where: { id: bookingId },
      select: { bookedByUserId: true },
    });
    if (!booking || booking.bookedByUserId !== userId) return null;
    return (await this.db.pitchBookingShare.count({ where: { bookingId, revokedAt: null } })) > 0;
  }

  async findSharedBooking(tokenHash: string, now: Date) {
    const share = await this.db.pitchBookingShare.findUnique({
      where: { tokenHash },
      select: {
        revokedAt: true,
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
    if (!share || share.revokedAt) return null;
    const { booking } = share;
    const place = booking.resource.pitchCapability.place;
    const link = (await this.playLinks.findLinks([booking.id])).get(booking.id);
    return {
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
    };
  }
}
