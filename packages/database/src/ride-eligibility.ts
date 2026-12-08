import { isSelectedResponseLive } from "@hooma/domain/rides";
import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Persistence adapter for the Ride-owned eligibility rules shared by every runtime that must agree on
 * who may take part in a Ride conversation: the API composition root and the Worker both build
 * `createRideEligibility` from their own database client. The lifecycle predicate itself is pure Ride
 * policy and lives in `@hooma/domain/rides`; this file only expresses the Community audience rule as
 * Prisma queries. Consumers (Whistle, Notifications) receive only the narrow capability they need.
 */

/** A User who currently belongs to a Community: an active (not left) membership. */
export function activeCommunityMemberWhere(userId: string): Prisma.CommunityWhereInput {
  return { memberships: { some: { userId, leftAt: null } } };
}

/** An OPEN, unexpired, COMMUNITY-scoped Request (the request-level half of the audience rule). */
function openCommunityRequestWhere(rideRequestId?: string): Prisma.RideRequestWhereInput {
  return {
    ...(rideRequestId ? { id: rideRequestId } : {}),
    audienceScope: "COMMUNITY",
    status: "OPEN",
    expiresAt: { gt: new Date() },
  };
}

/** An ACTIVE Community in which the Request's own requester is an active member. */
function requesterCommunityWhere(rideRequestId: string): Prisma.CommunityWhereInput {
  return {
    status: "ACTIVE",
    memberships: {
      some: { leftAt: null, user: { rideRequestsCreated: { some: { id: rideRequestId } } } },
    },
  };
}

/**
 * The single Community audience rule for a Ride Request (requirements §Ride audience, ADR-052).
 * The Request is COMMUNITY-scoped, OPEN and unexpired, and ONE targeted ACTIVE Community holds both
 * the viewer and the requester as active members. The viewer and the requester must share that same
 * Community: belonging to two different targeted Communities is not enough. The requester is their
 * own audience member, so the owner satisfies the rule for their own Request.
 *
 * - `communityId` fixes the Community (selected Community page); otherwise any targeted one qualifies.
 * - `rideRequestId` selects one Request; a list leaves it out and relies on `communityId`.
 *
 * For one Request, `filterPublicRequestRecipients` reuses `openCommunityRequestWhere` and
 * `requesterCommunityWhere`, so the same two halves decide a single viewer and a whole fan-out.
 */
export function communityRequestAudienceWhere(input: {
  readonly viewerUserId: string;
  readonly rideRequestId?: string;
  readonly communityId?: string;
}): Prisma.RideRequestWhereInput {
  const viewerMember = activeCommunityMemberWhere(input.viewerUserId);
  if (input.rideRequestId) {
    return {
      ...openCommunityRequestWhere(input.rideRequestId),
      communityAudiences: {
        some: {
          ...(input.communityId ? { communityId: input.communityId } : {}),
          community: { AND: [requesterCommunityWhere(input.rideRequestId), viewerMember] },
        },
      },
    };
  }
  const { communityId } = input;
  if (!communityId) throw new Error("A Community audience rule needs a Request or a Community");
  return {
    ...openCommunityRequestWhere(),
    communityAudiences: {
      some: {
        communityId,
        community: { status: "ACTIVE", ...viewerMember },
      },
    },
    requester: {
      communityMemberships: {
        some: {
          leftAt: null,
          communityId,
          community: { status: "ACTIVE", ...viewerMember },
        },
      },
    },
  };
}

/** The most public-board candidates one fan-out may ask about; callers bound their own list. */
export const MAX_PUBLIC_RECIPIENT_CANDIDATES = 200;

export type RideEligibilityDatabase = Pick<
  PrismaClient,
  "rideRequest" | "rideRequestDriverResponse"
>;

export interface RidePublicActorAuthorization {
  readonly ownerUserId: string;
  readonly actorIsOwner: boolean;
}

export interface RideLiveSelectionCounterpart {
  readonly rideRequestId: string;
  readonly counterpartUserId: string;
}

export interface RideEligibility {
  /**
   * The public board of an OPEN Community Request: the actor is an audience member (the owner
   * included). Null when the Request is not open to the actor. Grants no Ride participation.
   */
  authorizePublicOpenRequestActor(
    rideRequestId: string,
    actorUserId: string,
  ): Promise<RidePublicActorAuthorization | null>;

  /** Of the candidates, only those who are still audience members of that OPEN Request right now. */
  filterPublicRequestRecipients(
    rideRequestId: string,
    candidateUserIds: readonly string[],
  ): Promise<string[]>;

  /**
   * The other participant of ONE exact accepted response, while that response is live. Keyed by the
   * response identity: a replacement selection on the same Request is a different response and never
   * grants access through this one. Null when the response is not live or the actor is not a party.
   */
  resolveLiveSelectedCounterpart(
    responseId: string,
    actorUserId: string,
  ): Promise<RideLiveSelectionCounterpart | null>;
}

export function createRideEligibility(db: RideEligibilityDatabase): RideEligibility {
  return {
    async authorizePublicOpenRequestActor(rideRequestId, actorUserId) {
      const row = await db.rideRequest.findFirst({
        where: communityRequestAudienceWhere({ viewerUserId: actorUserId, rideRequestId }),
        select: { requesterUserId: true },
      });
      return row
        ? { ownerUserId: row.requesterUserId, actorIsOwner: row.requesterUserId === actorUserId }
        : null;
    },

    async filterPublicRequestRecipients(rideRequestId, candidateUserIds) {
      const candidates = [...new Set(candidateUserIds)];
      if (candidates.length > MAX_PUBLIC_RECIPIENT_CANDIDATES) {
        throw new RangeError("Too many public Ride recipient candidates");
      }
      if (candidates.length === 0) return [];
      // One nested read, however many candidates: the targeted Communities that hold the requester,
      // and the candidates among each one's active members.
      const request = await db.rideRequest.findFirst({
        where: openCommunityRequestWhere(rideRequestId),
        select: {
          communityAudiences: {
            where: { community: requesterCommunityWhere(rideRequestId) },
            select: {
              community: {
                select: {
                  memberships: {
                    where: { userId: { in: candidates }, leftAt: null },
                    select: { userId: true },
                  },
                },
              },
            },
          },
        },
      });
      const eligible = new Set(
        request?.communityAudiences.flatMap((audience) =>
          audience.community.memberships.map((membership) => membership.userId),
        ),
      );
      return candidates.filter((userId) => eligible.has(userId));
    },

    async resolveLiveSelectedCounterpart(responseId, actorUserId) {
      const row = await db.rideRequestDriverResponse.findUnique({
        where: { id: responseId },
        select: {
          status: true,
          driverUserId: true,
          rideRequestId: true,
          rideRequest: { select: { status: true, requesterUserId: true } },
        },
      });
      if (
        !row ||
        !isSelectedResponseLive({
          responseStatus: row.status,
          requestStatus: row.rideRequest.status,
        })
      ) {
        return null;
      }
      const ownerUserId = row.rideRequest.requesterUserId;
      if (actorUserId === row.driverUserId) {
        return { rideRequestId: row.rideRequestId, counterpartUserId: ownerUserId };
      }
      if (actorUserId === ownerUserId) {
        return { rideRequestId: row.rideRequestId, counterpartUserId: row.driverUserId };
      }
      return null;
    },
  };
}
