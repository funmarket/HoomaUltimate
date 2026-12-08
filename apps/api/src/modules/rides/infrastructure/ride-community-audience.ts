import type { Prisma, PrismaClient } from "@hooma/database";
import type { RideCommunitySummary } from "../application/ride-community-membership.reader.js";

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
      { memberships: { some: { userId: input.viewerUserId, leftAt: null } } },
      { memberships: { some: { userId: input.requesterUserId, leftAt: null } } },
    ],
  };
}

/**
 * The single Community audience rule for a Ride Request (requirements §Ride audience, ADR-052).
 * The Request is COMMUNITY-scoped, OPEN and unexpired, and ONE targeted ACTIVE Community holds both
 * the viewer and the requester as active members. The viewer and the requester must share that same
 * Community: belonging to two different targeted Communities is not enough.
 *
 * - `communityId` fixes the Community (selected Community page); otherwise any targeted one qualifies.
 * - `rideRequestId` selects one Request; a list leaves it out and relies on `communityId`.
 * - `viewerUserId` is left out only where the caller has already authorised the viewer separately
 *   (the Community interaction read); the requester and targeting conditions still apply.
 */
export function communityRequestAudienceWhere(input: {
  readonly viewerUserId?: string;
  readonly rideRequestId?: string;
  readonly communityId?: string;
}): Prisma.RideRequestWhereInput {
  if (!input.rideRequestId && !input.communityId) {
    throw new Error("A Community audience rule needs a Request or a Community");
  }
  const viewerMember = input.viewerUserId
    ? { memberships: { some: { userId: input.viewerUserId, leftAt: null } } }
    : {};
  return {
    ...(input.rideRequestId ? { id: input.rideRequestId } : {}),
    audienceScope: "COMMUNITY",
    status: "OPEN",
    expiresAt: { gt: new Date() },
    communityAudiences: {
      some: {
        ...(input.communityId ? { communityId: input.communityId } : {}),
        community: { status: "ACTIVE", ...viewerMember },
      },
    },
    requester: {
      communityMemberships: {
        some: {
          leftAt: null,
          ...(input.communityId ? { communityId: input.communityId } : {}),
          community: {
            status: "ACTIVE",
            ...viewerMember,
            ...(input.rideRequestId
              ? { rideRequestAudiences: { some: { rideRequestId: input.rideRequestId } } }
              : {}),
          },
        },
      },
    },
  };
}
