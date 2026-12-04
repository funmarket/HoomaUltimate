import {
  pitchRentalQuoteFactsSelect as quoteFactsSelect,
  Prisma,
  type PrismaClient,
} from "@hooma/database";
import {
  pitchRentalQuoteFactsFromProjection as toQuoteFacts,
  type PitchRentalConflict,
  type PitchRentalQuoteFacts,
} from "@hooma/domain/pitch";

export class PrismaPitchBookingQuoteRepository {
  constructor(private readonly db: PrismaClient) {}

  async getQuoteFacts(placeId: string, resourceId: string): Promise<PitchRentalQuoteFacts | null> {
    const row = await this.db.$transaction(
      (tx) =>
        tx.pitchResource.findFirst({
          where: {
            id: resourceId,
            archivedAt: null,
            pitchCapability: {
              placeId,
              kind: "PITCH",
              status: "APPROVED",
              place: { moderationStatus: "APPROVED", archivedAt: null },
            },
          },
          select: quoteFactsSelect,
        }),
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
    return row ? toQuoteFacts(row) : null;
  }

  async listConflicts(
    resourceId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchRentalConflict[]> {
    const [blocks, bookings] = await Promise.all([
      this.db.pitchScheduleBlock.findMany({
        where: {
          resourceId,
          cancelledAt: null,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { startsAt: true, endsAt: true },
      }),
      this.db.pitchBooking.findMany({
        where: { resourceId, status: "ACTIVE", startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
        select: { startsAt: true, endsAt: true },
      }),
    ]);
    return [...blocks, ...bookings];
  }
}
