import type { Prisma } from "@hooma/database";

export interface PitchAvailabilityWatchNotificationInput {
  readonly watchId: string;
  readonly recipientUserId: string;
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
      const dedupeKey = `pitch-slot-available:${input.watchId}`;
      await tx.userNotification.upsert({
        where: { dedupeKey },
        create: {
          recipientUserId: input.recipientUserId,
          actorUserId: null,
          type: "PITCH_SLOT_AVAILABLE",
          contextType: "PITCH_AVAILABILITY",
          contextId: input.placeId,
          dedupeKey,
          createdAt: input.createdAt,
        },
        update: {},
      });
    },
  };
}
