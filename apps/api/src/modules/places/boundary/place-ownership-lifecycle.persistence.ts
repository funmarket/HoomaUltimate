import { Prisma } from "@hooma/database";

/** Serialize Places ownership approval with Pitch-publisher listing edits. */
export async function lockApprovedPlaceOwnershipLifecycle(
  tx: Prisma.TransactionClient,
  placeId: string,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: string }>>(Prisma.sql`
    SELECT "id"
    FROM "Place"
    WHERE "id" = ${placeId}
      AND "moderationStatus" = 'APPROVED'
      AND "archivedAt" IS NULL
    FOR UPDATE
  `);
  return rows.length > 0;
}

/** Places-owned transaction check for Pitch listing edits and publisher handoff. */
export async function lockPitchListingEditor(
  tx: Prisma.TransactionClient,
  placeId: string,
  userId: string,
): Promise<boolean> {
  if (!(await lockApprovedPlaceOwnershipLifecycle(tx, placeId))) return false;
  const place = await tx.place.findFirst({
    where: {
      id: placeId,
      capabilities: { some: { kind: "PITCH", status: "APPROVED" } },
    },
    select: {
      suggestedByUserId: true,
      submissionOrigin: true,
      ownerships: { where: { revokedAt: null }, select: { userId: true } },
    },
  });
  if (!place) return false;
  if (place.ownerships.some((ownership) => ownership.userId === userId)) return true;
  if (place.ownerships.length) return false;
  return (
    place.suggestedByUserId === userId &&
    (place.submissionOrigin === "OWNER" || place.submissionOrigin === "FANHUB")
  );
}
