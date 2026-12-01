import type { PrismaClient } from "@hooma/database";

const DEFAULT_BATCH_SIZE = 500;

export interface PitchAvailabilityWatchExpiryResult {
  readonly expiredWatches: number;
}

export async function expirePitchAvailabilityWatches(
  database: PrismaClient,
  now = new Date(),
  batchSize = DEFAULT_BATCH_SIZE,
): Promise<PitchAvailabilityWatchExpiryResult> {
  if (!Number.isFinite(now.getTime())) {
    throw new RangeError("Pitch availability watch expiry requires a valid instant");
  }
  if (!Number.isInteger(batchSize) || batchSize < 1 || batchSize > DEFAULT_BATCH_SIZE) {
    throw new RangeError("Pitch availability watch expiry batch size is invalid");
  }

  const candidates = await database.pitchAvailabilityWatch.findMany({
    where: {
      expiresAt: { lte: now },
      notifiedAt: null,
      cancelledAt: null,
      expiredAt: null,
    },
    select: { id: true },
    orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
    take: batchSize,
  });
  if (candidates.length === 0) return { expiredWatches: 0 };

  const changed = await database.pitchAvailabilityWatch.updateMany({
    where: {
      id: { in: candidates.map(({ id }) => id) },
      expiresAt: { lte: now },
      notifiedAt: null,
      cancelledAt: null,
      expiredAt: null,
    },
    data: { expiredAt: now },
  });
  return { expiredWatches: changed.count };
}
