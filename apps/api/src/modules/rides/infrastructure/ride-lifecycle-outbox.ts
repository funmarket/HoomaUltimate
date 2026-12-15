import {
  RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
  type RideLifecycleNotification,
} from "@hooma/contracts/notifications";
import type { Prisma } from "@hooma/database";

export async function enqueueRideNotices(
  tx: Prisma.TransactionClient,
  notices: readonly RideLifecycleNotification[],
): Promise<void> {
  if (!notices.length) return;
  await tx.outboxEvent.createMany({
    data: notices.map((notice) => ({
      topic: RIDE_LIFECYCLE_NOTIFICATION_TOPIC,
      aggregateType: notice.contextType === "RIDE" ? "RideOffer" : "RideRequest",
      aggregateId: notice.contextId,
      payload: notice,
    })),
  });
}

type SeatTransition = {
  readonly id: string;
  readonly attemptNumber: number;
  readonly passengerUserId: string;
  readonly status: string;
};

export function seatNotice(
  rideOfferId: string,
  seat: SeatTransition,
  actorUserId: string,
  driverUserId: string,
  now: Date,
): RideLifecycleNotification {
  return {
    type: "RIDE_OFFER_PARTICIPATION_CHANGED",
    contextType: "RIDE",
    contextId: rideOfferId,
    participationId: seat.id,
    attemptNumber: seat.attemptNumber,
    transitionId: `seat:${seat.id}:${seat.status}`,
    recipientUserId: actorUserId === driverUserId ? seat.passengerUserId : driverUserId,
    actorUserId,
    occurredAt: now.toISOString(),
  };
}
