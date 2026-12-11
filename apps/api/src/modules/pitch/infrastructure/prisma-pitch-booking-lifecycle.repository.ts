import { enqueuePitchShareTargetNotices } from "./pitch-share-target-notice.js";
import {
  PITCH_BOOKING_CANCELLED_TOPIC,
  PITCH_BOOKING_CONFIRMED_TOPIC,
  PITCH_BOOKING_NO_SHOW_TOPIC,
  PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC,
  PITCH_SLOT_RELEASED_TOPIC,
} from "@hooma/contracts/pitch";
import { lockPitchResourceRow, type Prisma, type PrismaClient } from "@hooma/database";
import {
  canCancelPitchBooking,
  canConfirmPitchBooking,
  canMarkPitchBookingNoShow,
  pitchYellowCardExpiry,
} from "@hooma/domain/pitch";
import type { AuditWriter } from "../../audit/application/audit-writer.js";
import { lockActiveVerifiedPlaceOwner } from "../../places/boundary/pitch-owner-authority.persistence.js";
import type {
  PitchLifecycleOutcome,
  PitchNoShowOutcome,
} from "../application/pitch-booking.repository.js";

const lifecycleSelect = {
  id: true,
  resourceId: true,
  bookedByUserId: true,
  startsAt: true,
  endsAt: true,
  status: true,
  confirmedAt: true,
  noShowAt: true,
  resource: { select: { pitchCapability: { select: { placeId: true } } } },
} satisfies Prisma.PitchBookingSelect;

type Tx = Prisma.TransactionClient;

export class PrismaPitchBookingLifecycleRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly auditWriter: AuditWriter,
  ) {}

  /** Owner decision: confirm the reservation (independent of payment). */
  async confirm(ownerUserId: string, bookingId: string, now: Date): Promise<PitchLifecycleOutcome> {
    return this.db.$transaction(async (tx) => {
      const scope = await this.lockOwnerScope(tx, ownerUserId, bookingId);
      if (scope.kind !== "LOCKED") return scope;
      const { booking } = scope;
      if (!canConfirmPitchBooking(booking, now)) return { kind: "NOT_ALLOWED" };
      const updated = await tx.pitchBooking.updateMany({
        where: { id: booking.id, status: "ACTIVE", confirmedAt: null },
        data: { confirmedAt: now, confirmedByUserId: ownerUserId },
      });
      if (updated.count !== 1) return { kind: "NOT_ALLOWED" };
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: ownerUserId,
          action: "PITCH_BOOKING_CONFIRMED_BY_VENUE",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: { placeId: scope.placeId, resourceId: booking.resourceId },
        },
        tx,
      );
      const earlierShares = await tx.pitchBookingShareTarget.findMany({
        where: { bookingId: booking.id },
        select: { id: true, createdByUserId: true, targetType: true, targetId: true },
      });
      await enqueuePitchShareTargetNotices(
        tx,
        earlierShares.map(({ id, createdByUserId, targetType, targetId }) => ({
          shareTargetId: id,
          actorUserId: createdByUserId,
          targetType,
          targetId,
        })),
        now,
      );
      if (booking.bookedByUserId !== ownerUserId) {
        await tx.outboxEvent.create({
          data: {
            topic: PITCH_BOOKING_CONFIRMED_TOPIC,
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
      return { kind: "DONE" };
    });
  }

  /** The customer (before start) or the venue owner (until the game ends) releases the slot. */
  async cancel(
    userId: string,
    bookingId: string,
    now: Date,
    reason: string | undefined,
  ): Promise<PitchLifecycleOutcome> {
    return this.db.$transaction(async (tx) => {
      const initial = await tx.pitchBooking.findUnique({
        where: { id: bookingId },
        select: lifecycleSelect,
      });
      if (!initial) return { kind: "NOT_FOUND" };
      const placeId = initial.resource.pitchCapability.placeId;
      const isCustomer = initial.bookedByUserId === userId;
      if (!isCustomer && !(await lockActiveVerifiedPlaceOwner(tx, placeId, userId))) {
        return { kind: "NOT_FOUND" };
      }
      if (!(await lockPitchResourceRow(tx, initial.resourceId))) return { kind: "NOT_FOUND" };
      const booking = await tx.pitchBooking.findUnique({
        where: { id: bookingId },
        select: lifecycleSelect,
      });
      if (!booking) return { kind: "NOT_FOUND" };
      const role = isCustomer ? "CUSTOMER" : "OWNER";
      if (!canCancelPitchBooking(booking, role, now)) return { kind: "NOT_ALLOWED" };
      const updated = await tx.pitchBooking.updateMany({
        where: { id: booking.id, status: "ACTIVE" },
        data: {
          status: "CANCELLED",
          cancelledAt: now,
          cancelledByUserId: userId,
          cancelReason: role === "CUSTOMER" ? "CUSTOMER_CANCELLED" : (reason ?? "OWNER_CANCELLED"),
        },
      });
      if (updated.count !== 1) return { kind: "NOT_ALLOWED" };
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: userId,
          action: "PITCH_BOOKING_CANCELLED",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: { placeId, resourceId: booking.resourceId, cancelledBy: role },
        },
        tx,
      );
      const recipients =
        role === "CUSTOMER"
          ? (
              await tx.placeOwnership.findMany({
                where: { placeId, revokedAt: null, userId: { not: userId } },
                select: { userId: true },
              })
            ).map((owner) => owner.userId)
          : booking.bookedByUserId === userId
            ? []
            : [booking.bookedByUserId];
      for (const recipientUserId of recipients) {
        await tx.outboxEvent.create({
          data: {
            topic: PITCH_BOOKING_CANCELLED_TOPIC,
            aggregateType: "PitchBooking",
            aggregateId: booking.id,
            payload: {
              recipientUserId,
              actorUserId: userId,
              bookingId: booking.id,
              cancelledBy: role,
              cancelledAt: now.toISOString(),
            },
          },
        });
      }
      await tx.outboxEvent.create({
        data: {
          topic: PITCH_BOOKING_RELEASED_FOR_PLAY_TOPIC,
          aggregateType: "PitchBooking",
          aggregateId: booking.id,
          payload: { bookingId: booking.id, cancelledAt: now.toISOString() },
        },
      });
      await tx.outboxEvent.create({
        data: {
          topic: PITCH_SLOT_RELEASED_TOPIC,
          aggregateType: "PitchResource",
          aggregateId: booking.resourceId,
          payload: {
            resourceId: booking.resourceId,
            placeId,
            startsAt: booking.startsAt.toISOString(),
            endsAt: booking.endsAt.toISOString(),
            availableAt: now.toISOString(),
          },
        },
      });
      return { kind: "DONE" };
    });
  }

  /** The owner records that the customer did not show up; this issues the customer's warning. */
  async markNoShow(ownerUserId: string, bookingId: string, now: Date): Promise<PitchNoShowOutcome> {
    return this.db.$transaction(async (tx) => {
      const scope = await this.lockOwnerScope(tx, ownerUserId, bookingId);
      if (scope.kind !== "LOCKED") return scope;
      const { booking } = scope;
      if (booking.bookedByUserId === ownerUserId) return { kind: "NOT_ALLOWED" };
      if (!canMarkPitchBookingNoShow(booking, now)) return { kind: "NOT_ALLOWED" };
      const updated = await tx.pitchBooking.updateMany({
        where: { id: booking.id, status: { in: ["ACTIVE", "COMPLETED"] }, noShowAt: null },
        data: { noShowAt: now },
      });
      if (updated.count !== 1) return { kind: "NOT_ALLOWED" };
      const expiresAt = pitchYellowCardExpiry(now);
      await tx.pitchNoShowWarning.create({
        data: {
          userId: booking.bookedByUserId,
          bookingId: booking.id,
          issuedByUserId: ownerUserId,
          issuedAt: now,
          expiresAt,
        },
      });
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: ownerUserId,
          action: "PITCH_BOOKING_NO_SHOW_RECORDED",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: { placeId: scope.placeId, resourceId: booking.resourceId },
        },
        tx,
      );
      await tx.outboxEvent.create({
        data: {
          topic: PITCH_BOOKING_NO_SHOW_TOPIC,
          aggregateType: "PitchBooking",
          aggregateId: booking.id,
          payload: {
            recipientUserId: booking.bookedByUserId,
            actorUserId: ownerUserId,
            bookingId: booking.id,
            recordedAt: now.toISOString(),
          },
        },
      });
      return { kind: "DONE", recipientUserId: booking.bookedByUserId, expiresAt };
    });
  }

  /** A venue owner withdraws a no-show warning (for example recorded by mistake); audited, final. */
  async withdrawNoShow(
    ownerUserId: string,
    bookingId: string,
    now: Date,
  ): Promise<PitchLifecycleOutcome> {
    return this.db.$transaction(async (tx) => {
      const scope = await this.lockOwnerScope(tx, ownerUserId, bookingId);
      if (scope.kind !== "LOCKED") return scope;
      const { booking } = scope;
      const withdrawn = await tx.pitchNoShowWarning.updateMany({
        where: { bookingId: booking.id, withdrawnAt: null },
        data: { withdrawnAt: now },
      });
      if (withdrawn.count !== 1) return { kind: "NOT_ALLOWED" };
      await this.auditWriter.writeInTransaction(
        {
          actorUserId: ownerUserId,
          action: "PITCH_BOOKING_NO_SHOW_WITHDRAWN",
          entityType: "PitchBooking",
          entityId: booking.id,
          metadata: { placeId: scope.placeId, resourceId: booking.resourceId },
        },
        tx,
      );
      return { kind: "DONE" };
    });
  }

  private async lockOwnerScope(
    tx: Tx,
    ownerUserId: string,
    bookingId: string,
  ): Promise<
    | { readonly kind: "NOT_FOUND" }
    | {
        readonly kind: "LOCKED";
        readonly placeId: string;
        readonly booking: NonNullable<Awaited<ReturnType<typeof loadBooking>>>;
      }
  > {
    const initial = await tx.pitchBooking.findUnique({
      where: { id: bookingId },
      select: lifecycleSelect,
    });
    if (!initial) return { kind: "NOT_FOUND" };
    const placeId = initial.resource.pitchCapability.placeId;
    if (!(await lockActiveVerifiedPlaceOwner(tx, placeId, ownerUserId))) {
      return { kind: "NOT_FOUND" };
    }
    if (!(await lockPitchResourceRow(tx, initial.resourceId))) return { kind: "NOT_FOUND" };
    const booking = await loadBooking(tx, bookingId);
    if (!booking) return { kind: "NOT_FOUND" };
    return { kind: "LOCKED", placeId, booking };
  }
}

function loadBooking(tx: Tx, bookingId: string) {
  return tx.pitchBooking.findUnique({ where: { id: bookingId }, select: lifecycleSelect });
}
