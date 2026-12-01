import { Prisma } from "@prisma/client";

export interface LockedPitchResourceRow {
  readonly id: string;
  readonly pitchCapabilityId: string;
  readonly archivedAt: Date | null;
}

export async function lockPitchResourceRow(
  tx: Prisma.TransactionClient,
  resourceId: string,
): Promise<LockedPitchResourceRow | null> {
  const rows = await tx.$queryRaw<LockedPitchResourceRow[]>(Prisma.sql`
    SELECT "id", "pitchCapabilityId", "archivedAt"
    FROM "PitchResource"
    WHERE "id" = ${resourceId}
    FOR UPDATE
  `);
  return rows[0] ?? null;
}
