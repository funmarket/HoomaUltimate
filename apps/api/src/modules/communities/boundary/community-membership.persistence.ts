import { Prisma } from "@hooma/database";

/**
 * Community-owned transaction check for other domains' writes that depend on active membership.
 * Locks the users' active memberships in the given active Communities (FOR SHARE), so a concurrent
 * leave, removal or archive blocks until the caller's transaction ends, and a change that committed
 * first is seen by the caller's next read. The caller then reads membership as usual.
 */
export async function lockActiveCommunityMemberships(
  tx: Prisma.TransactionClient,
  input: { readonly communityIds: readonly string[]; readonly userIds: readonly string[] },
): Promise<void> {
  if (!input.communityIds.length || !input.userIds.length) return;
  await tx.$queryRaw(Prisma.sql`
    SELECT m."id"
    FROM "CommunityMembership" m
    JOIN "Community" c ON c."id" = m."communityId"
    WHERE m."communityId" IN (${Prisma.join(input.communityIds)})
      AND m."userId" IN (${Prisma.join(input.userIds)})
      AND m."leftAt" IS NULL
      AND c."status" = 'ACTIVE'
    ORDER BY m."id"
    FOR SHARE OF m
  `);
}
