import type { Prisma, PrismaClient } from "@hooma/database";
import type {
  RideMineResponseList,
  RideMineResponseListQuery,
  RideRequestResponse,
  RideRequestResponseOwnerListQuery,
  RideRequestResponseStatus,
} from "@hooma/contracts/ride-request-responses";
import type {
  RideRequestResponsePage,
  RideRequestResponseRepository,
  RideRespondableRequest,
} from "../application/ride-request-response.repository.js";
import { lockActiveCommunityMemberships } from "../../communities/boundary/community-membership.persistence.js";
import { RideError } from "../domain/ride-error.js";
import { assertRideRequestStatusTransition } from "../domain/ride-policy.js";
import {
  canTransitionRideRequestResponseStatus,
  isDriverSelectionRequest,
} from "../domain/ride-request-response-policy.js";
import {
  lockRideRequest,
  publicRideRequestSelect,
  serializePublicRideRequest,
} from "./prisma-ride.repository.js";

const responseSelect = {
  id: true,
  rideRequestId: true,
  driverUserId: true,
  status: true,
  createdAt: true,
  respondedAt: true,
} as const;

type ResponseRow = {
  readonly id: string;
  readonly rideRequestId: string;
  readonly driverUserId: string;
  readonly status: RideRequestResponseStatus;
  readonly createdAt: Date;
  readonly respondedAt: Date | null;
};

function serializeResponse(row: ResponseRow): RideRequestResponse {
  return {
    id: row.id,
    rideRequestId: row.rideRequestId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    respondedAt: row.respondedAt?.toISOString() ?? null,
  };
}

export class PrismaRideRequestResponseRepository implements RideRequestResponseRepository {
  constructor(private readonly db: PrismaClient) {}

  async getRespondableRequest(rideRequestId: string): Promise<RideRespondableRequest | null> {
    return this.db.rideRequest.findUnique({
      where: { id: rideRequestId },
      select: {
        id: true,
        requesterUserId: true,
        status: true,
        expiresAt: true,
        audienceScope: true,
        matchDayLeg: true,
        endpointPolicy: true,
      },
    });
  }

  async hasSharedCommunityAudience(input: {
    readonly rideRequestId: string;
    readonly requesterUserId: string;
    readonly driverUserId: string;
  }): Promise<boolean> {
    return (await findSharedCommunityId(this.db, input)) !== null;
  }

  async getForDriver(
    rideRequestId: string,
    driverUserId: string,
  ): Promise<RideRequestResponse | null> {
    const row = await this.db.rideRequestDriverResponse.findUnique({
      where: { rideRequestId_driverUserId: { rideRequestId, driverUserId } },
      select: responseSelect,
    });
    return row ? serializeResponse(row) : null;
  }

  async listForRequester(
    rideRequestId: string,
    requesterUserId: string,
    query: RideRequestResponseOwnerListQuery,
  ): Promise<RideRequestResponsePage | null> {
    const owned = await this.db.rideRequest.findFirst({
      where: { id: rideRequestId, requesterUserId },
      select: { id: true },
    });
    if (!owned) return null;
    const rows = await this.db.rideRequestDriverResponse.findMany({
      where: { rideRequestId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: query.limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      select: responseSelect,
    });
    return {
      items: rows
        .slice(0, query.limit)
        .map((row) => ({ ...serializeResponse(row), driverUserId: row.driverUserId })),
      nextCursor: rows.length > query.limit ? (rows[query.limit - 1]?.id ?? null) : null,
    };
  }

  async listForDriver(
    driverUserId: string,
    query: RideMineResponseListQuery,
  ): Promise<RideMineResponseList> {
    const rows = await this.db.rideRequestDriverResponse.findMany({
      where: { driverUserId },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: query.limit + 1,
      ...(query.responseCursor ? { cursor: { id: query.responseCursor }, skip: 1 } : {}),
      select: {
        ...responseSelect,
        rideRequest: { select: { ...publicRideRequestSelect, requesterUserId: true } },
      },
    });
    const page = rows.slice(0, query.limit);
    const items = await Promise.all(
      page.map(async (row) => ({
        ...serializeResponse(row),
        request: serializePublicRideRequest(row.rideRequest),
        detailHref: await this.detailHrefFor(row.rideRequest, driverUserId),
      })),
    );
    return {
      items,
      nextCursor: rows.length > query.limit ? (rows[query.limit - 1]?.id ?? null) : null,
    };
  }

  /**
   * Where the driver may open this Request now. Only an open Request has a detail route. A Global one
   * is public; a Community one needs a Community the driver and the requester are both active in, and
   * with none there is no link rather than a guessed or broadened one.
   */
  private async detailHrefFor(
    request: {
      readonly id: string;
      readonly status: string;
      readonly expiresAt: Date;
      readonly audienceScope: string;
      readonly requesterUserId: string;
    },
    driverUserId: string,
  ): Promise<string | null> {
    if (request.status !== "OPEN" || request.expiresAt <= new Date()) return null;
    const base = `/rides/requests/${encodeURIComponent(request.id)}`;
    if (request.audienceScope !== "COMMUNITY") return base;
    const communityId = await findSharedCommunityId(this.db, {
      rideRequestId: request.id,
      requesterUserId: request.requesterUserId,
      driverUserId,
    });
    return communityId ? `${base}?community=${encodeURIComponent(communityId)}` : null;
  }

  async submit(input: {
    readonly rideRequestId: string;
    readonly driverUserId: string;
  }): Promise<RideRequestResponse> {
    return this.db.$transaction(async (tx) => {
      const request = await lockRideRequest(tx, input.rideRequestId);
      if (!request) throw new RideError("RIDE_REQUEST_NOT_FOUND", "Ride request not found");

      // A repeated submission returns the saved response and never reopens a declined one.
      const existing = await tx.rideRequestDriverResponse.findUnique({
        where: {
          rideRequestId_driverUserId: {
            rideRequestId: input.rideRequestId,
            driverUserId: input.driverUserId,
          },
        },
        select: responseSelect,
      });
      if (existing) return serializeResponse(existing);

      // Fresh time after the lock wait, so a response cannot land after expiry.
      const now = new Date();
      if (request.requesterUserId === input.driverUserId || !isDriverSelectionRequest(request)) {
        throw new RideError(
          "RIDE_REQUEST_RESPONSE_FORBIDDEN",
          "This Ride request does not accept your response",
        );
      }
      if (request.status !== "OPEN" || request.expiresAt <= now) {
        throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "This Ride request is no longer open");
      }

      if (!(await driverMatchesCommunityAudience(tx, request, input.driverUserId))) {
        throw new RideError(
          "RIDE_REQUEST_RESPONSE_FORBIDDEN",
          "This Ride request does not accept your response",
        );
      }
      assertNotExpiredAfterWait(request);

      const created = await tx.rideRequestDriverResponse.create({
        data: { rideRequestId: input.rideRequestId, driverUserId: input.driverUserId },
        select: responseSelect,
      });
      return serializeResponse(created);
    });
  }

  async decide(input: {
    readonly rideRequestId: string;
    readonly responseId: string;
    readonly requesterUserId: string;
    readonly decision: "ACCEPTED" | "REJECTED";
  }): Promise<RideRequestResponse> {
    return this.db.$transaction(async (tx) => {
      const request = await lockRideRequest(tx, input.rideRequestId);
      if (!request || request.requesterUserId !== input.requesterUserId) {
        throw new RideError("RIDE_REQUEST_MANAGE_FORBIDDEN", "Ride request owner access required");
      }
      const response = await tx.rideRequestDriverResponse.findFirst({
        where: { id: input.responseId, rideRequestId: input.rideRequestId },
        select: responseSelect,
      });
      if (!response) {
        throw new RideError("RIDE_REQUEST_RESPONSE_NOT_FOUND", "Ride request response not found");
      }

      // Fresh time after the lock wait, so a selection cannot land after expiry.
      const now = new Date();
      if (request.status !== "OPEN" || request.expiresAt <= now) {
        throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "This Ride request is no longer open");
      }
      if (!canTransitionRideRequestResponseStatus(response.status, input.decision)) {
        throw new RideError(
          "RIDE_REQUEST_RESPONSE_NOT_AVAILABLE",
          "This response has already been decided",
        );
      }

      if (
        input.decision === "ACCEPTED" &&
        !(await driverMatchesCommunityAudience(tx, request, response.driverUserId))
      ) {
        throw new RideError(
          "RIDE_REQUEST_RESPONSE_NOT_AVAILABLE",
          "This driver is no longer eligible for this Ride request",
        );
      }
      if (input.decision === "ACCEPTED") assertNotExpiredAfterWait(request);

      const decided = await tx.rideRequestDriverResponse.update({
        where: { id: response.id },
        data: { status: input.decision, respondedAt: now },
        select: responseSelect,
      });
      if (input.decision === "ACCEPTED") {
        await tx.rideRequestDriverResponse.updateMany({
          where: {
            rideRequestId: input.rideRequestId,
            status: "OFFERED",
            id: { not: response.id },
          },
          data: { status: "REJECTED", respondedAt: now },
        });
        assertRideRequestStatusTransition(request.status, "MATCHED");
        await tx.rideRequest.update({
          where: { id: input.rideRequestId },
          data: { status: "MATCHED" },
          select: { id: true },
        });
      }
      return serializeResponse(decided);
    });
  }
}

/**
 * The Community check waits on membership locks, so a Request can expire during it. Expiry is judged
 * again with fresh time after that wait and before the first write.
 */
function assertNotExpiredAfterWait(request: { readonly expiresAt: Date }): void {
  if (request.expiresAt <= new Date()) {
    throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "This Ride request is no longer open");
  }
}

/**
 * The Ride-owned Community rule for driver responses: the driver and the requester must both be active
 * members of at least one of the same active Communities the Request targets. Membership in two
 * different targeted Communities does not count. Returns that Community, or null when none is shared.
 */
async function findSharedCommunityId(
  client: Pick<Prisma.TransactionClient, "rideRequestCommunityAudience">,
  input: {
    readonly rideRequestId: string;
    readonly requesterUserId: string;
    readonly driverUserId: string;
  },
): Promise<string | null> {
  const shared = await client.rideRequestCommunityAudience.findFirst({
    where: {
      rideRequestId: input.rideRequestId,
      community: {
        status: "ACTIVE",
        AND: [
          { memberships: { some: { userId: input.driverUserId, leftAt: null } } },
          { memberships: { some: { userId: input.requesterUserId, leftAt: null } } },
        ],
      },
    },
    orderBy: [{ createdAt: "asc" }, { communityId: "asc" }],
    select: { communityId: true },
  });
  return shared?.communityId ?? null;
}

/**
 * Community decision for a write, made under the Request lock: audience rows cannot change while it is
 * held, and the Community-owned lock makes a concurrent leave, removal or archive wait for this
 * transaction (or be seen by it). Global Requests have no Community audience.
 */
async function driverMatchesCommunityAudience(
  tx: Prisma.TransactionClient,
  request: {
    readonly id: string;
    readonly requesterUserId: string;
    readonly audienceScope: string;
  },
  driverUserId: string,
): Promise<boolean> {
  if (request.audienceScope !== "COMMUNITY") return true;
  const audiences = await tx.rideRequestCommunityAudience.findMany({
    where: { rideRequestId: request.id },
    select: { communityId: true },
  });
  await lockActiveCommunityMemberships(tx, {
    communityIds: audiences.map((audience) => audience.communityId),
    userIds: [request.requesterUserId, driverUserId],
  });
  const shared = await findSharedCommunityId(tx, {
    rideRequestId: request.id,
    requesterUserId: request.requesterUserId,
    driverUserId,
  });
  return shared !== null;
}
