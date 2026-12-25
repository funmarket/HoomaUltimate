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
