import type {
  PitchBookingCreateInput,
  PitchBookingSummary,
  PitchRateRule,
  PitchResourceScheduleEntry,
} from "@hooma/contracts/pitch";
import { Prisma, type PrismaClient } from "@hooma/database";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  PitchBookingCreateOutcome,
  PitchBookingEvaluation,
  PitchBookingRepository,
} from "../application/pitch-booking.repository.js";
import type {
  PitchRentalConflict,
  PitchRentalQuoteFacts,
} from "../application/pitch-rental-quote.policy.js";

const bookingSelect = Prisma.validator<Prisma.PitchBookingSelect>()({
  id: true,
  resourceId: true,
  startsAt: true,
  endsAt: true,
  durationMinutes: true,
  quotedPriceMinor: true,
  quotedCurrency: true,
  status: true,
  createdAt: true,
  resource: { select: { pitchCapability: { select: { placeId: true } } } },
});

export class PrismaPitchBookingRepository implements PitchBookingRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async getQuoteFacts(placeId: string, resourceId: string): Promise<PitchRentalQuoteFacts | null> {
    const row = await this.db.pitchResource.findFirst({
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

  async createBooking(
    userId: string,
    placeId: string,
    resourceId: string,
    input: PitchBookingCreateInput,
    evaluate: PitchBookingEvaluation,
  ): Promise<PitchBookingCreateOutcome> {
    try {
      return await this.db.$transaction(
        async (tx): Promise<PitchBookingCreateOutcome> => {
          const locked = await tx.$queryRaw<
            Array<{ id: string; archivedAt: Date | null }>
          >(Prisma.sql`
          SELECT "id", "archivedAt"
          FROM "PitchResource"
          WHERE "id" = ${resourceId}
          FOR UPDATE
        `);
          if (!locked.length || locked[0]!.archivedAt) return { kind: "RESOURCE_NOT_FOUND" };

          const existing = await tx.pitchBooking.findUnique({
            where: {
              bookedByUserId_idempotencyKey: {
                bookedByUserId: userId,
                idempotencyKey: input.idempotencyKey,
              },
            },
            select: bookingSelect,
          });
          if (existing) {
            return sameRequest(existing, placeId, resourceId, input)
              ? { kind: "IDEMPOTENT", booking: toSummary(existing) }
              : { kind: "IDEMPOTENCY_KEY_REUSED" };
          }

          const row = await tx.pitchResource.findFirst({
            where: {
              id: resourceId,
              pitchCapability: {
                placeId,
                kind: "PITCH",
                status: "APPROVED",
                place: { moderationStatus: "APPROVED", archivedAt: null },
              },
            },
            select: quoteFactsSelect,
          });
          if (!row) return { kind: "RESOURCE_NOT_FOUND" };
          const facts = toQuoteFacts(row);
          const tentative = evaluate(facts, []);
          if (tentative.kind !== "QUOTED") return { kind: "REJECTED", outcome: tentative };
          const [blocks, bookings] = await Promise.all([
            tx.pitchScheduleBlock.findMany({
              where: {
                resourceId,
                cancelledAt: null,
                startsAt: { lt: new Date(tentative.quote.endsAt) },
                endsAt: { gt: new Date(tentative.quote.startsAt) },
              },
              select: { startsAt: true, endsAt: true },
            }),
            tx.pitchBooking.findMany({
              where: {
                resourceId,
                status: "ACTIVE",
                startsAt: { lt: new Date(tentative.quote.endsAt) },
                endsAt: { gt: new Date(tentative.quote.startsAt) },
              },
              select: { startsAt: true, endsAt: true },
            }),
          ]);
          const outcome = evaluate(facts, [...blocks, ...bookings]);
          if (outcome.kind !== "QUOTED") return { kind: "REJECTED", outcome };
          // Paid reservations are not held: canonical payment orchestration is not enabled yet.
          if (outcome.quote.amountMinor > 0) {
            return { kind: "PAYMENTS_UNAVAILABLE", quote: outcome.quote };
          }
          const booking = await tx.pitchBooking.create({
            data: {
              resourceId,
              bookedByUserId: userId,
              startsAt: new Date(outcome.quote.startsAt),
              endsAt: new Date(outcome.quote.endsAt),
              durationMinutes: outcome.quote.durationMinutes,
              quotedPriceMinor: outcome.quote.amountMinor,
              quotedCurrency: outcome.quote.currency,
              idempotencyKey: input.idempotencyKey,
              status: "ACTIVE",
            },
            select: bookingSelect,
          });
          await this.auditWriter.writeInTransaction(
            {
              actorUserId: userId,
              action: "PITCH_BOOKING_CREATED",
              entityType: "PitchBooking",
              entityId: booking.id,
              metadata: {
                placeId,
                resourceId,
                startsAt: outcome.quote.startsAt,
                endsAt: outcome.quote.endsAt,
                durationMinutes: outcome.quote.durationMinutes,
                quotedPriceMinor: outcome.quote.amountMinor,
                quotedCurrency: outcome.quote.currency,
              },
            },
            tx,
          );
          return { kind: "CREATED", booking: toSummary(booking) };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.db.pitchBooking.findUnique({
          where: {
            bookedByUserId_idempotencyKey: {
              bookedByUserId: userId,
              idempotencyKey: input.idempotencyKey,
            },
          },
          select: bookingSelect,
        });
        if (existing) {
          return sameRequest(existing, placeId, resourceId, input)
            ? { kind: "IDEMPOTENT", booking: toSummary(existing) }
            : { kind: "IDEMPOTENCY_KEY_REUSED" };
        }
      }
      throw error;
    }
  }
}

const quoteFactsSelect = Prisma.validator<Prisma.PitchResourceSelect>()({
  id: true,
  slotDurationMinutes: true,
  baseRateMinor: true,
  currency: true,
  schedules: {
    select: { weekday: true, startMinute: true, endMinute: true },
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
  },
  rateRules: {
    select: { weekday: true, startMinute: true, endMinute: true, priceMinor: true },
    orderBy: [{ weekday: "asc" }, { startMinute: "asc" }],
  },
  pitchCapability: {
    select: { place: { select: { id: true, countryCode: true, timezone: true } } },
  },
});

function toQuoteFacts(
  row: Prisma.PitchResourceGetPayload<{ select: typeof quoteFactsSelect }>,
): PitchRentalQuoteFacts {
  const currency =
    row.currency === "TND" || row.currency === "EUR" || row.currency === "USD"
      ? row.currency
      : null;
  return {
    place: {
      id: row.pitchCapability.place.id,
      countryCode: row.pitchCapability.place.countryCode,
      timeZone: row.pitchCapability.place.timezone,
    },
    resource: {
      id: row.id,
      slotDurationMinutes: row.slotDurationMinutes,
      baseRateMinor: row.baseRateMinor,
      currency,
    },
    schedules: row.schedules as readonly PitchResourceScheduleEntry[],
    rateRules: row.rateRules as readonly PitchRateRule[],
  };
}

type SelectedBooking = Prisma.PitchBookingGetPayload<{ select: typeof bookingSelect }>;
function toSummary(row: SelectedBooking): PitchBookingSummary {
  return {
    id: row.id,
    resourceId: row.resourceId,
    placeId: row.resource.pitchCapability.placeId,
    startsAt: row.startsAt.toISOString(),
    endsAt: row.endsAt.toISOString(),
    durationMinutes: row.durationMinutes,
    quotedPriceMinor: row.quotedPriceMinor,
    quotedCurrency: row.quotedCurrency as PitchBookingSummary["quotedCurrency"],
    status: row.status,
    createdAt: row.createdAt.toISOString(),
  };
}

function sameRequest(
  row: SelectedBooking,
  placeId: string,
  resourceId: string,
  input: PitchBookingCreateInput,
): boolean {
  return (
    row.resourceId === resourceId &&
    row.resource.pitchCapability.placeId === placeId &&
    row.startsAt.toISOString() === new Date(input.startsAt).toISOString() &&
    row.durationMinutes === input.durationMinutes
  );
}

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
