import type { Prisma } from "@hooma/database";

/** Read the public-safe Watch presentation for already-authorized event rows. */
export async function readWatchCulturalDetails(
  db: Pick<Prisma.TransactionClient, "watchCulturalEventDetails">,
  eventIds: readonly string[],
) {
  const rows = eventIds.length
    ? await db.watchCulturalEventDetails.findMany({
        where: { eventId: { in: [...eventIds] } },
        select: { eventId: true, culturalCategory: true, imageUrl: true },
      })
    : [];
  return new Map(rows.map((row) => [row.eventId, row]));
}
