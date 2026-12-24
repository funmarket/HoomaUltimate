import { Prisma, utcTimestamp } from "@hooma/database";

/** Whistle owns current-session authorship; Ride separately filters these candidate identities. */
export async function notificationParticipantPage(
  tx: Prisma.TransactionClient,
  input: {
    contextId: string;
    actorUserId: string;
    createdAt: string;
    afterUserId?: string | undefined;
  },
  limit: number,
): Promise<string[]> {
  const rows = await tx.$queryRaw<Array<{ authorUserId: string }>>(Prisma.sql`
    SELECT DISTINCT "authorUserId" FROM "WhistleMetadata"
    WHERE "contextType" = 'RIDE' AND "contextId" = ${input.contextId}
      AND "expiresAt" > (clock_timestamp() AT TIME ZONE 'UTC')
      AND "createdAt" <= ${utcTimestamp(new Date(input.createdAt))}
      AND "authorUserId" <> ${input.actorUserId}
      ${input.afterUserId ? Prisma.sql`AND "authorUserId" > ${input.afterUserId}` : Prisma.empty}
    ORDER BY "authorUserId" ASC LIMIT ${limit}
  `);
  return rows.map((row) => row.authorUserId);
}
