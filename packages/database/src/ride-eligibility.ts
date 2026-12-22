import { isSelectedResponseLive } from "@hooma/domain/rides";
import { Prisma, type PrismaClient } from "@prisma/client";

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
  readonly kind?: "HOOMA" | "ATHLETES";
}): Prisma.RideRequestWhereInput {
  const athletes = {
    some: {
      ...(input.communityId ? { athletesCommunityId: input.communityId } : {}),
      athletesCommunity: {
        status: "ACTIVE" as const,
        AND: [
          { memberships: { some: { userId: input.viewerUserId, leftAt: null } } },
          ...(input.rideRequestId
            ? [
                {
                  memberships: {
                    some: {
                      leftAt: null,
                      user: { rideRequestsCreated: { some: { id: input.rideRequestId } } },
                    },
                  },
                },
              ]
            : []),
        ],
      },
    },
  };
  if (input.kind === "ATHLETES") {
    return {
      ...openCommunityRequestWhere(input.rideRequestId),
      athletesAudiences: athletes,
      ...(!input.rideRequestId && input.communityId
        ? {
            requester: {
              athletesMemberships: {
                some: { leftAt: null, athletesCommunityId: input.communityId },
              },
            },
          }
        : {}),
    };
  }
  const viewerMember = activeCommunityMemberWhere(input.viewerUserId);
  if (input.rideRequestId) {
    return {
      ...openCommunityRequestWhere(input.rideRequestId),
      OR: [
        {
          communityAudiences: {
            some: {
              ...(input.communityId ? { communityId: input.communityId } : {}),
              community: { AND: [requesterCommunityWhere(input.rideRequestId), viewerMember] },
            },
          },
        },
        ...(!input.communityId && !input.kind ? [{ athletesAudiences: athletes }] : []),
      ],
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
  "rideRequest" | "rideRequestDriverResponse" | "$queryRaw"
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
      // Use one statement and one snapshot across the two canonical membership tables.
      const rows = await db.$queryRaw<{ userId: string }[]>`
        WITH live AS (
          SELECT id, "requesterUserId" FROM "RideRequest"
          WHERE id = ${rideRequestId} AND "audienceScope" = 'COMMUNITY'
            AND status = 'OPEN' AND "expiresAt" > CAST(${new Date().toISOString()} AS timestamp)
        )
        SELECT member."userId"
        FROM live
        JOIN "RideRequestCommunityAudience" target ON target."rideRequestId" = live.id
        JOIN "Community" community ON community.id = target."communityId" AND community.status = 'ACTIVE'
        JOIN "CommunityMembership" owner ON owner."communityId" = community.id
          AND owner."userId" = live."requesterUserId" AND owner."leftAt" IS NULL
        JOIN "CommunityMembership" member ON member."communityId" = community.id
          AND member."leftAt" IS NULL AND member."userId" IN (${Prisma.join(candidates)})
        UNION
        SELECT member."userId"
        FROM live
        JOIN "RideRequestAthletesAudience" target ON target."rideRequestId" = live.id
        JOIN "AthletesCommunity" community ON community.id = target."athletesCommunityId" AND community.status = 'ACTIVE'
        JOIN "AthletesMembership" owner ON owner."athletesCommunityId" = community.id
          AND owner."userId" = live."requesterUserId" AND owner."leftAt" IS NULL
        JOIN "AthletesMembership" member ON member."athletesCommunityId" = community.id
          AND member."leftAt" IS NULL AND member."userId" IN (${Prisma.join(candidates)})
      `;
      const eligible = new Set(rows.map(({ userId }) => userId));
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
