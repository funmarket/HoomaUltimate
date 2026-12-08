import type { Prisma, PrismaClient } from "@prisma/client";

/**
 * Ride-owned eligibility rules shared by every runtime that must agree on who may take part in a
 * Ride conversation: the API composition root and the Worker both build `createRideEligibility`
 * from their own database client. The Ride domain owns these predicates; consumers (Whistle,
 * Notifications) receive only the narrow capability they need and never restate a rule.
 */

/** The live selection of a Request: its response is ACCEPTED and the Request is still MATCHED. No clock term. */
export function isSelectedResponseLive(input: {
  readonly responseStatus: string;
  readonly requestStatus: string;
}): boolean {
  return input.responseStatus === "ACCEPTED" && input.requestStatus === "MATCHED";
}

/** A User who currently belongs to a Community: an active (not left) membership. */
export function activeCommunityMemberWhere(userId: string): Prisma.CommunityWhereInput {
  return { memberships: { some: { userId, leftAt: null } } };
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
 */
export function communityRequestAudienceWhere(input: {
  readonly viewerUserId: string;
  readonly rideRequestId?: string;
  readonly communityId?: string;
}): Prisma.RideRequestWhereInput {
  if (!input.rideRequestId && !input.communityId) {
    throw new Error("A Community audience rule needs a Request or a Community");
  }
  const viewerMember = activeCommunityMemberWhere(input.viewerUserId);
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
      const checks = await Promise.all(
        candidates.map(async (viewerUserId) => ({
          viewerUserId,
          row: await db.rideRequest.findFirst({
            where: communityRequestAudienceWhere({ viewerUserId, rideRequestId }),
            select: { id: true },
          }),
        })),
      );
      return checks.filter((check) => check.row !== null).map((check) => check.viewerUserId);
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
