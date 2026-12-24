import type { PitchBookingCreateInput } from "@hooma/contracts/pitch";
import {
  lockPitchResourceRow,
  pitchRentalQuoteFactsSelect as quoteFactsSelect,
  Prisma,
  type PrismaClient,
} from "@hooma/database";
import {
  PITCH_UNCONFIRMED_HOLD_LIMIT,
  pitchRentalQuoteFactsFromProjection as toQuoteFacts,
} from "@hooma/domain/pitch";
import { PITCH_BOOKING_CREATED_TOPIC } from "@hooma/contracts/pitch";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import type {
  PitchBookingCreateOutcome,
  PitchBookingEvaluation,
} from "../application/pitch-booking.repository.js";
import { bookingSelect, sameRequest, toSummary } from "./pitch-booking.projections.js";

export class PrismaPitchBookingCreateRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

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
          const locked = await lockPitchResourceRow(tx, resourceId);
          if (!locked || locked.archivedAt) return { kind: "RESOURCE_NOT_FOUND" };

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

          const heldWithoutConfirmation = await tx.pitchBooking.count({
            where: {
              bookedByUserId: userId,
              status: "ACTIVE",
              confirmedAt: null,
              endsAt: { gt: new Date() },
            },
          });
          if (heldWithoutConfirmation >= PITCH_UNCONFIRMED_HOLD_LIMIT) {
            return { kind: "UNCONFIRMED_LIMIT_REACHED" };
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
          if (input.expectedAmountMinor === undefined || input.expectedCurrency === undefined) {
            return { kind: "QUOTE_REQUIRED" };
          }
          if (
            outcome.quote.amountMinor !== input.expectedAmountMinor ||
            outcome.quote.currency !== input.expectedCurrency
          ) {
            return { kind: "PRICE_CHANGED" };
          }
          if (outcome.quote.amountMinor > 0 && !input.paymentMethod) {
            return { kind: "PAYMENT_METHOD_REQUIRED" };
          }
          if (outcome.quote.amountMinor === 0 && input.paymentMethod) {
            return { kind: "PAYMENT_METHOD_NOT_APPLICABLE" };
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
              paymentMethod: input.paymentMethod ?? null,
              paymentStatus: outcome.quote.amountMinor > 0 ? "UNPAID" : "NOT_REQUIRED",
              idempotencyKey: input.idempotencyKey,
              callbackPhone: input.callbackPhone,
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
                paymentMethod: booking.paymentMethod,
                paymentStatus: booking.paymentStatus,
              },
            },
            tx,
          );
          const owners = await tx.placeOwnership.findMany({
            where: { placeId, revokedAt: null, userId: { not: userId } },
            select: { userId: true },
          });
          for (const owner of owners) {
            await tx.outboxEvent.create({
              data: {
                topic: PITCH_BOOKING_CREATED_TOPIC,
                aggregateType: "PitchBooking",
                aggregateId: booking.id,
                payload: {
                  recipientUserId: owner.userId,
                  actorUserId: userId,
                  bookingId: booking.id,
                  createdAt: booking.createdAt.toISOString(),
                },
              },
            });
          }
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

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}
