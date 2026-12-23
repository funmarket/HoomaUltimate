import type { PrismaClient } from "@hooma/database";
import type {
  EventShareAccess,
  EventShareRepository,
} from "../application/event-share.repository.js";

export class PrismaEventShareRepository implements EventShareRepository {
  constructor(private readonly db: PrismaClient) {}

  async access(eventId: string, userId: string): Promise<EventShareAccess | null> {
    const event = await this.db.event.findUnique({
      where: { id: eventId },
      select: {
        createdByUserId: true,
        communityId: true,
        type: true,
        status: true,
        playDetails: { select: { visibility: true } },
        rsvps: {
          where: { userId, status: { in: ["CONFIRMED", "ATTENDED"] } },
          select: { id: true },
        },
      },
    });
    if (!event) return null;
    return {
      createdByUserId: event.createdByUserId,
      communityId: event.communityId,
      type: event.type,
      status: event.status,
      inviteOnly: event.playDetails?.visibility === "PRIVATE",
      confirmedParticipant: event.rsvps.length > 0,
    };
  }

  async create(input: { eventId: string; userId: string; tokenHash: string }): Promise<void> {
    await this.db.$transaction([
      this.db.eventShare.updateMany({
        where: { eventId: input.eventId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
      this.db.eventShare.create({
        data: {
          eventId: input.eventId,
          createdByUserId: input.userId,
          tokenHash: input.tokenHash,
        },
      }),
    ]);
  }

  async revoke(eventId: string): Promise<number> {
    const result = await this.db.eventShare.updateMany({
      where: { eventId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return result.count;
  }

  async hasActive(eventId: string): Promise<boolean> {
    return (await this.db.eventShare.count({ where: { eventId, revokedAt: null } })) > 0;
  }

  async findShared(tokenHash: string, now: Date) {
    const share = await this.db.eventShare.findUnique({
      where: { tokenHash },
      select: {
        revokedAt: true,
        event: {
          select: {
            id: true,
            type: true,
            status: true,
            title: true,
            startsAt: true,
            endsAt: true,
            timezone: true,
            venueName: true,
            address: true,
            capacity: true,
            place: { select: { name: true, city: true } },
            playDetails: { select: { format: true, skillLevel: true, visibility: true } },
            _count: { select: { rsvps: { where: { status: { in: ["CONFIRMED", "ATTENDED"] } } } } },
          },
        },
      },
    });
    if (!share || share.revokedAt || share.event.type !== "PLAY" || !share.event.playDetails) {
      return null;
    }
    const { event } = share;
    const inviteOnly = event.playDetails!.visibility === "PRIVATE";
    const spotsLeft =
      event.capacity === null ? null : Math.max(event.capacity - event._count.rsvps, 0);
    const upcoming = event.status === "PUBLISHED" && event.startsAt > now;
    return {
      title: event.title,
      status: event.status,
      startsAt: event.startsAt.toISOString(),
      endsAt: event.endsAt?.toISOString() ?? null,
      timeZone: event.timezone,
      placeName: event.place?.name ?? event.venueName ?? event.address,
      city: event.place?.city ?? null,
      format: event.playDetails!.format,
      skillLevel: event.playDetails!.skillLevel,
      inviteOnly,
      spotsLeft,
      canJoin: upcoming && !inviteOnly,
      eventId: inviteOnly ? null : event.id,
    };
  }
}
