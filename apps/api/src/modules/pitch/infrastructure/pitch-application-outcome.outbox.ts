import { PITCH_APPLICATION_REVIEWED_TOPIC } from "@hooma/contracts/pitch";
import type { Prisma } from "@hooma/database";

/**
 * Queues the outcome of a Platform Admin Pitch review for the Global Notifications Outbox worker.
 * The reviewer is never notified of their own decision, and the review note is not carried.
 */
export async function enqueuePitchApplicationOutcome(
  tx: Prisma.TransactionClient,
  input: {
    readonly recipientUserId: string;
    readonly actorUserId: string;
    readonly placeId: string;
    readonly target: "INITIAL_SUGGESTION" | "OWNER_REVISION";
    readonly decision: "APPROVED" | "REJECTED";
    readonly reviewedAt: Date;
  },
): Promise<void> {
  if (input.recipientUserId === input.actorUserId) return;
  await tx.outboxEvent.create({
    data: {
      topic: PITCH_APPLICATION_REVIEWED_TOPIC,
      aggregateType: "Place",
      aggregateId: input.placeId,
      payload: {
        recipientUserId: input.recipientUserId,
        actorUserId: input.actorUserId,
        placeId: input.placeId,
        target: input.target,
        decision: input.decision,
        reviewedAt: input.reviewedAt.toISOString(),
      },
    },
  });
}
