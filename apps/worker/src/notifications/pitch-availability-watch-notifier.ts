import type { Prisma } from "@hooma/database";

export interface PitchAvailabilityWatchNotificationInput {
  readonly watches: ReadonlyArray<{ readonly watchId: string; readonly recipientUserId: string }>;
  readonly placeId: string;
  readonly createdAt: Date;
}

export interface PitchAvailabilityWatchNotifier {
  writeInTransaction(
    tx: Prisma.TransactionClient,
    input: PitchAvailabilityWatchNotificationInput,
  ): Promise<void>;
}

export function createPitchAvailabilityWatchNotifier(): PitchAvailabilityWatchNotifier {
  return {
    async writeInTransaction(tx, input) {
      if (!input.watches.length) return;
      await tx.userNotification.createMany({
        data: input.watches.map((watch) => ({
          recipientUserId: watch.recipientUserId,
          actorUserId: null,
          type: "PITCH_SLOT_AVAILABLE",
          contextType: "PITCH_AVAILABILITY",
          contextId: input.placeId,
          dedupeKey: `pitch-slot-available:${watch.watchId}`,
          createdAt: input.createdAt,
        })),
        skipDuplicates: true,
      });
    },
  };
}
