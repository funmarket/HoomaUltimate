import { Prisma } from "@prisma/client";

export type GroupAudienceType = "COMMUNITY" | "TEAM" | "ATHLETES";

/**
 * One ordered page of the Users who currently belong to a group, excluding one User.
 * Each predicate mirrors the owning domain's own membership answer: an active membership in an
 * ACTIVE Community / Athletes community, or an active player or unrevoked responsibility in an
 * ACTIVE Team. Callers page by `afterUserId` and never see anything beyond user ids.
 */
export async function activeGroupMemberPage(
  tx: Prisma.TransactionClient,
  input: {
    readonly targetType: GroupAudienceType;
    readonly targetId: string;
    readonly excludeUserId: string;
    readonly afterUserId?: string | undefined;
    readonly limit: number;
  },
): Promise<string[]> {
  const after = input.afterUserId
    ? Prisma.sql`AND m."userId" > ${input.afterUserId}`
    : Prisma.empty;
  const members =
    input.targetType === "COMMUNITY"
      ? Prisma.sql`SELECT m."userId" FROM "CommunityMembership" m JOIN "Community" g ON g."id" = m."communityId"
          WHERE m."communityId" = ${input.targetId} AND m."leftAt" IS NULL AND g."status" = 'ACTIVE'`
      : input.targetType === "ATHLETES"
        ? Prisma.sql`SELECT m."userId" FROM "AthletesMembership" m JOIN "AthletesCommunity" g ON g."id" = m."athletesCommunityId"
            WHERE m."athletesCommunityId" = ${input.targetId} AND m."leftAt" IS NULL AND g."status" = 'ACTIVE'`
        : Prisma.sql`SELECT m."userId" FROM (
              SELECT "userId" FROM "TeamPlayer" WHERE "teamId" = ${input.targetId} AND "active" = true
              UNION
              SELECT "userId" FROM "TeamResponsibilityAssignment" WHERE "teamId" = ${input.targetId} AND "revokedAt" IS NULL
            ) m WHERE EXISTS (SELECT 1 FROM "Team" g WHERE g."id" = ${input.targetId} AND g."status" = 'ACTIVE')`;
  const rows = await tx.$queryRaw<Array<{ userId: string }>>(Prisma.sql`
    SELECT DISTINCT m."userId" FROM (${members}) m
    WHERE m."userId" <> ${input.excludeUserId} ${after}
    ORDER BY m."userId" ASC LIMIT ${input.limit}
  `);
  return rows.map((row) => row.userId);
}
