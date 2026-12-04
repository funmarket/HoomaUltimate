import {
  pitchRentalQuoteFactsSelect as quoteFactsSelect,
  Prisma,
  type PrismaClient,
} from "@hooma/database";
import {
  pitchRentalQuoteFactsFromProjection as toQuoteFacts,
  type PitchRentalConflict,
  type PitchRentalQuoteOutcome,
} from "@hooma/domain/pitch";
import type { PitchBookingEvaluation } from "../application/pitch-booking.repository.js";

export class PrismaPitchBookingQuoteRepository {
  constructor(private readonly db: PrismaClient) {}

  async evaluateQuote(
    placeId: string,
    resourceId: string,
    evaluate: PitchBookingEvaluation,
  ): Promise<PitchRentalQuoteOutcome | null> {
    return this.db.$transaction(
      async (tx) => {
        const row = await tx.pitchResource.findFirst({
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
        });
        if (!row) return null;
        const facts = toQuoteFacts(row);
        const preliminary = evaluate(facts, []);
        if (preliminary.kind !== "QUOTED") return preliminary;
        const conflicts = await this.listConflicts(
          tx,
          resourceId,
          new Date(preliminary.quote.startsAt),
          new Date(preliminary.quote.endsAt),
        );
        return evaluate(facts, conflicts);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  private async listConflicts(
    tx: Prisma.TransactionClient,
    resourceId: string,
    startsAt: Date,
    endsAt: Date,
  ): Promise<readonly PitchRentalConflict[]> {
    const [blocks, bookings] = await Promise.all([
      tx.pitchScheduleBlock.findMany({
        where: {
          resourceId,
          cancelledAt: null,
          startsAt: { lt: endsAt },
          endsAt: { gt: startsAt },
        },
        select: { startsAt: true, endsAt: true },
      }),
      tx.pitchBooking.findMany({
        where: { resourceId, status: "ACTIVE", startsAt: { lt: endsAt }, endsAt: { gt: startsAt } },
        select: { startsAt: true, endsAt: true },
      }),
    ]);
    return [...blocks, ...bookings];
  }
}
