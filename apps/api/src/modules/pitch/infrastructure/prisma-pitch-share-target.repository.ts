import type { PitchGroupBookingCard, PitchShareTarget } from "@hooma/contracts/pitch";
import type { PrismaClient } from "@hooma/database";
import { canJoinFromPitchShare, pitchShareState } from "@hooma/domain/pitch";
import type {
  PitchShareTargetBooking,
  PitchShareTargetRepository,
} from "../application/pitch-share-target.repository.js";

export class PrismaPitchShareTargetRepository implements PitchShareTargetRepository {
  constructor(private readonly db: PrismaClient) {}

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
    await this.db.pitchBookingShareTarget.upsert({
      where: {
        bookingId_targetType_targetId: {
          bookingId: input.bookingId,
          targetType: input.target.targetType,
          targetId: input.target.targetId,
        },
      },
      create: {
        bookingId: input.bookingId,
        targetType: input.target.targetType,
        targetId: input.target.targetId,
        createdByUserId: input.userId,
      },
      update: {},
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

  async listCards(
    targetType: PitchShareTarget["targetType"],
    targetId: string,
    now: Date,
    limit: number,
  ): Promise<PitchGroupBookingCard[]> {
    const rows = await this.db.pitchBookingShareTarget.findMany({
      where: {
        targetType,
        targetId,
        booking: { status: "ACTIVE", endsAt: { gt: now } },
      },
      orderBy: [{ booking: { startsAt: "asc" } }, { id: "asc" }],
      take: limit,
      select: {
        id: true,
        createdBy: { select: { presentation: { select: { username: true, displayName: true } } } },
        booking: {
          select: {
            status: true,
            confirmedAt: true,
            startsAt: true,
            endsAt: true,
            playEvent: { select: { id: true, status: true } },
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
    return rows.map(({ id, createdBy, booking }) => {
      const place = booking.resource.pitchCapability.place;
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
        playEventId: booking.playEvent?.status === "PUBLISHED" ? booking.playEvent.id : null,
        sharedBy: {
          username: createdBy.presentation?.username ?? "",
          displayName: createdBy.presentation?.displayName ?? "",
        },
      };
    });
  }
}
