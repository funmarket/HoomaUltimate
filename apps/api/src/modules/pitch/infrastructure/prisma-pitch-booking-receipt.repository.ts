import { PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC } from "@hooma/contracts/pitch";
import { lockPitchResourceRow, type PrismaClient } from "@hooma/database";
import { isPitchCashBookingExpired } from "@hooma/domain/pitch";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import { lockActiveVerifiedPlaceOwner } from "../../places/boundary/pitch-owner-authority.persistence.js";
import type { PitchPaymentConfirmationOutcome } from "../application/pitch-booking.repository.js";

export class PrismaPitchBookingReceiptRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  async confirmPaymentReceipt(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchPaymentConfirmationOutcome> {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.pitchBooking.findUnique({
        where: { id: bookingId },
        select: {
          resourceId: true,
          resource: { select: { pitchCapability: { select: { placeId: true } } } },
        },
      });
      if (!initial) return { kind: "NOT_FOUND" };
      const placeId = initial.resource.pitchCapability.placeId;
      if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, ownerUserId))) {
        return { kind: "NOT_OWNER" };
      }
      if (!(await lockPitchResourceRow(tx, initial.resourceId))) return { kind: "NOT_FOUND" };

      const booking = await tx.pitchBooking.findUnique({
        where: { id: bookingId },
        select: {
          id: true,
          resourceId: true,
          bookedByUserId: true,
          startsAt: true,
          endsAt: true,
          quotedPriceMinor: true,
          quotedCurrency: true,
          paymentMethod: true,
          paymentStatus: true,
          status: true,
          resource: {
            select: {
              pitchCapability: {
                select: {
                  placeId: true,
                },
              },
            },
          },
        },
      });
      if (!booking) return { kind: "NOT_FOUND" };
      if (
        booking.resourceId !== initial.resourceId ||
        booking.resource.pitchCapability.placeId !== placeId
      )
        return { kind: "NOT_FOUND" };
      if (booking.paymentStatus === "PAID") return { kind: "ALREADY_PAID" };
      if (
        booking.status !== "ACTIVE" ||
        booking.quotedPriceMinor <= 0 ||
        booking.paymentStatus !== "UNPAID" ||
        booking.paymentMethod === null
      ) {
        return { kind: "NOT_CONFIRMABLE" };
      }
      if (
        isPitchCashBookingExpired(
          booking.paymentMethod,
          booking.paymentStatus,
          booking.status,
          booking.startsAt,
          now,
        )
      ) {
        return { kind: "CASH_DEADLINE_PASSED" };
      }

      const update = await tx.pitchBooking.updateMany({
        where: { id: booking.id, status: "ACTIVE", paymentStatus: "UNPAID" },
        data: { paymentStatus: "PAID" },
      });
      if (update.count !== 1) return { kind: "NOT_CONFIRMABLE" };

      await this.auditWriter.writeInTransaction(
        {
          actorUserId: ownerUserId,
          action: "PITCH_BOOKING_PAYMENT_CONFIRMED",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: {
            placeId: booking.resource.pitchCapability.placeId,
            resourceId: booking.resourceId,
            paymentMethod: booking.paymentMethod,
            previousPaymentStatus: "UNPAID",
            paymentStatus: "PAID",
          },
        },
        tx,
      );
      if (booking.bookedByUserId !== ownerUserId) {
        await tx.outboxEvent.create({
          data: {
            topic: PITCH_BOOKING_PAYMENT_CONFIRMED_TOPIC,
            aggregateType: "PitchBooking",
            aggregateId: booking.id,
            payload: {
              recipientUserId: booking.bookedByUserId,
              actorUserId: ownerUserId,
              bookingId: booking.id,
              confirmedAt: now.toISOString(),
            },
          },
        });
      }
      return { kind: "CONFIRMED" };
    });
  }
}
