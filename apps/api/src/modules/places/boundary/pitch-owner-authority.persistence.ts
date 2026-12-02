import { Prisma } from "@hooma/database";

type PlaceTransaction = Prisma.TransactionClient;

/**
 * Serializes Pitch owner operations with canonical Place archive and ownership changes.
 * This capability reads and locks Places-owned authority only; it does not mutate Places data.
 */
export async function lockActiveVerifiedPlaceOwner(
  tx: PlaceTransaction,
  placeId: string,
  userId: string,
): Promise<boolean> {
  const places = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "Place"
    WHERE "id" = ${placeId}
      AND "moderationStatus" = 'APPROVED'
      AND "archivedAt" IS NULL
    FOR UPDATE
  `);
  if (!places.length) return false;

  const ownerships = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "PlaceOwnership"
    WHERE "placeId" = ${placeId}
      AND "userId" = ${userId}
      AND "revokedAt" IS NULL
    FOR UPDATE
  `);
  return ownerships.length > 0;
}
