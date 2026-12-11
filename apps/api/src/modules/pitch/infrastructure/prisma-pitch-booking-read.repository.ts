import type {
  PitchBookingHistoryQuery,
  PitchBookingReadItem,
  PitchPlaceBookingQuery,
} from "@hooma/contracts/pitch";
import type { Prisma, PrismaClient } from "@hooma/database";
import type { PitchPlayLinkReader } from "../application/pitch-play-link.reader.js";
import type { PitchBookingReadPageOutcome } from "../application/pitch-booking.repository.js";
import {
  bookingReadSelect,
  ownerWhere,
  ownerWhereForViewer,
  pageResult,
  toReadItem,
} from "./pitch-booking.projections.js";

/** A reservation the owner still has to confirm (the Pitch lifecycle's pending state). */
const AWAITING_WHERE: Prisma.PitchBookingWhereInput = { status: "ACTIVE", confirmedAt: null };

export class PrismaPitchBookingReadRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly playLinks: PitchPlayLinkReader,
  ) {}

  async findReadableBooking(
    userId: string,
    bookingId: string,
  ): Promise<PitchBookingReadItem | null> {
    const row = await this.db.pitchBooking.findFirst({
      where: {
        id: bookingId,
        OR: [{ bookedByUserId: userId }, ownerWhereForViewer(userId)],
      },
      select: bookingReadSelect,
    });
    if (!row) return null;
    const isOwner = row.resource.pitchCapability.place.ownerships.some(
      (ownership) => ownership.userId === userId,
    );
    const link = (await this.playLinks.findLinks([row.id])).get(row.id);
    return toReadItem(row, isOwner ? "OWNER" : "CUSTOMER", link?.eventId ?? null);
  }

  async listForCustomer(
    userId: string,
    query: PitchBookingHistoryQuery,
  ): Promise<PitchBookingReadPageOutcome> {
    const where: Prisma.PitchBookingWhereInput = { bookedByUserId: userId };
    if (query.cursor) {
      const cursor = await this.db.pitchBooking.findFirst({
        where: { id: query.cursor, bookedByUserId: userId },
        select: { id: true, startsAt: true },
      });
      if (!cursor) return { kind: "INVALID_CURSOR" };
      where.AND = [
        { bookedByUserId: userId },
        {
          OR: [
            { startsAt: { lt: cursor.startsAt } },
            { startsAt: cursor.startsAt, id: { lt: cursor.id } },
          ],
        },
      ];
    }
    const rows = await this.db.pitchBooking.findMany({
      where,
      select: bookingReadSelect,
      orderBy: [{ startsAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
    });
    const links = await this.playLinks.findLinks(rows.map((row) => row.id));
    return { kind: "PAGE", page: pageResult(rows, query.limit, "CUSTOMER", links) };
  }

  async listForPlaceOwner(
    userId: string,
    placeId: string,
    query: PitchPlaceBookingQuery,
  ): Promise<PitchBookingReadPageOutcome> {
    if (!(await this.isActiveOwner(userId, placeId))) return { kind: "ACCESS_DENIED" };
    const ownerScope = ownerWhere(placeId, userId);
    const awaiting = query.view === "awaiting";
    const viewScope: Prisma.PitchBookingWhereInput =
      query.view === undefined ? {} : awaiting ? AWAITING_WHERE : { NOT: AWAITING_WHERE };
    const scope: Prisma.PitchBookingWhereInput = { AND: [ownerScope, viewScope] };
    const where: Prisma.PitchBookingWhereInput = { AND: [scope] };
    if (query.cursor) {
      const cursor = await this.db.pitchBooking.findFirst({
        where: { AND: [{ id: query.cursor }, scope] },
        select: { id: true, startsAt: true, createdAt: true },
      });
      if (!cursor) return { kind: "INVALID_CURSOR" };
      where.AND = [
        scope,
        awaiting
          ? {
              OR: [
                { createdAt: { gt: cursor.createdAt } },
                { createdAt: cursor.createdAt, id: { gt: cursor.id } },
              ],
            }
          : {
              OR: [
                { startsAt: { lt: cursor.startsAt } },
                { startsAt: cursor.startsAt, id: { lt: cursor.id } },
              ],
            },
      ];
    }
    const rows = await this.db.pitchBooking.findMany({
      where,
      select: bookingReadSelect,
      orderBy: awaiting
        ? [{ createdAt: "asc" }, { id: "asc" }]
        : [{ startsAt: "desc" }, { id: "desc" }],
      take: query.limit + 1,
    });
    const links = await this.playLinks.findLinks(rows.map((row) => row.id));
    return { kind: "PAGE", page: pageResult(rows, query.limit, "OWNER", links) };
  }

  /** The exact number of reservations awaiting confirmation, from one indexed count. */
  async countAwaitingForPlaceOwner(userId: string, placeId: string): Promise<number | null> {
    if (!(await this.isActiveOwner(userId, placeId))) return null;
    return this.db.pitchBooking.count({
      where: { AND: [ownerWhere(placeId, userId), AWAITING_WHERE] },
    });
  }

  private async isActiveOwner(userId: string, placeId: string): Promise<boolean> {
    return Boolean(
      await this.db.placeOwnership.findFirst({
        where: { placeId, userId, revokedAt: null },
        select: { id: true },
      }),
    );
  }
}
