import { activeCommunityMemberWhere } from "@hooma/database";
import type { Prisma, PrismaClient } from "@hooma/database";
import type { RideCommunityTargets } from "@hooma/contracts/rides";
import type { RideCommunitySummary } from "../application/ride-community-membership.reader.js";
import { RideError } from "../domain/ride-error.js";

type Db = Prisma.TransactionClient | PrismaClient;

/** The Communities a User currently belongs to: active membership in an ACTIVE Community. */
export async function activeMembershipCommunities(
  db: Db,
  userId: string,
): Promise<RideCommunitySummary[]> {
  const rows = await db.communityMembership.findMany({
    where: { userId, leftAt: null, community: { status: "ACTIVE" } },
    orderBy: [{ joinedAt: "asc" }, { communityId: "asc" }],
    select: { community: { select: { id: true, name: true, slug: true } } },
  });
  return rows.map((row) => row.community);
}

export async function isActiveCommunityMember(
  db: Db,
  userId: string,
  communityId: string,
): Promise<boolean> {
  const membership = await db.communityMembership.findFirst({
    where: { userId, communityId, leftAt: null, community: { status: "ACTIVE" } },
    select: { communityId: true },
  });
  return membership !== null;
}

/** A Community both Users currently belong to: active, with an active membership for each. */
export function activeSharedCommunityWhere(input: {
  readonly viewerUserId: string;
  readonly requesterUserId: string;
}): Prisma.CommunityWhereInput {
  return {
    status: "ACTIVE",
    AND: [
      activeCommunityMemberWhere(input.viewerUserId),
      activeCommunityMemberWhere(input.requesterUserId),
    ],
  };
}

export { communityRequestAudienceWhere } from "@hooma/database";

export async function activeAthletesCommunities(db: Db, userId: string) {
  const rows = await db.athletesMembership.findMany({
    where: { userId, leftAt: null, athletesCommunity: { status: "ACTIVE" } },
    orderBy: [{ joinedAt: "asc" }, { athletesCommunityId: "asc" }],
    select: { athletesCommunity: { select: { id: true, name: true, slug: true } } },
  });
  return rows.map(({ athletesCommunity }) => ({ ...athletesCommunity, kind: "ATHLETES" as const }));
}

/** The selected Communities and Athletes groups, refused unless the User belongs to every one. */
export async function requireSelectedCommunities(
  tx: Prisma.TransactionClient,
  userId: string,
  targets: RideCommunityTargets,
) {
  const communityIds = [...new Set(targets.communityIds)].sort();
  const athletesCommunityIds = [...new Set(targets.athletesCommunityIds)].sort();
  const [memberships, athleteMemberships] = await Promise.all([
    communityIds.length ? activeMembershipCommunities(tx, userId) : [],
    athletesCommunityIds.length ? activeAthletesCommunities(tx, userId) : [],
  ]);
  if (
    communityIds.some((id) => !memberships.some((target) => target.id === id)) ||
    athletesCommunityIds.some((id) => !athleteMemberships.some((target) => target.id === id))
  ) {
    throw new RideError(
      "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
      "Community target is not available for this Ride",
    );
  }
  return { communityIds, athletesCommunityIds };
}
