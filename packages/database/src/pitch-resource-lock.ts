import { Prisma } from "@prisma/client";

export interface LockedPitchResourceRow {
  readonly id: string;
  readonly pitchCapabilityId: string;
  readonly archivedAt: Date | null;
}

export async function lockPitchResourceRow(
  tx: Prisma.TransactionClient,
  resourceId: string,
  expectedPitchCapabilityId?: string,
): Promise<LockedPitchResourceRow | null> {
  const capabilityFilter = expectedPitchCapabilityId
    ? Prisma.sql`AND "pitchCapabilityId" = ${expectedPitchCapabilityId}`
    : Prisma.empty;
  const rows = await tx.$queryRaw<LockedPitchResourceRow[]>(Prisma.sql`
    SELECT "id", "pitchCapabilityId", "archivedAt"
    FROM "PitchResource"
    WHERE "id" = ${resourceId}
    ${capabilityFilter}
    FOR UPDATE
  `);
  return rows[0] ?? null;
}
