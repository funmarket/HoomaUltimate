import { PITCH_SHARE_TARGET_NOTIFY_TOPIC } from "@hooma/contracts/pitch";
import type { Prisma } from "@hooma/database";

/** Queue one deduplicated notify intent per shared group, in the caller's transaction. */
export async function enqueuePitchShareTargetNotices(
  tx: Prisma.TransactionClient,
  targets: ReadonlyArray<{
    shareTargetId: string;
    actorUserId: string;
    targetType: "COMMUNITY" | "TEAM" | "ATHLETES";
    targetId: string;
  }>,
  now = new Date(),
): Promise<void> {
  for (const target of targets) {
    await tx.outboxEvent.upsert({
      where: { id: `pitch-share-target-notify:${target.shareTargetId}` },
      create: {
        id: `pitch-share-target-notify:${target.shareTargetId}`,
        topic: PITCH_SHARE_TARGET_NOTIFY_TOPIC,
        aggregateType: "PitchBookingShareTarget",
        aggregateId: target.shareTargetId,
        payload: { ...target, requestedAt: now.toISOString() },
      },
      update: {},
    });
  }
}
