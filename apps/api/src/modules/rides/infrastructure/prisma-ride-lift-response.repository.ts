import { Prisma, type PrismaClient } from "@hooma/database";
import type { RideErrorCode } from "../domain/ride-error.js";
import type {
  RideLiftCreateResult,
  RideLiftRequestGate,
  RideLiftResolveResult,
  RideLiftResponseRecord,
  RideLiftResponseRepository,
} from "../application/ride-lift-response.repository.js";

const responseSelect = {
  id: true,
  rideRequestId: true,
  responderUserId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
} as const;

type ResponseRow = {
  id: string;
  rideRequestId: string;
  responderUserId: string;
  status: RideLiftResponseRecord["status"];
  createdAt: Date;
  updatedAt: Date;
  resolvedAt: Date | null;
};

function toRecord(row: ResponseRow): RideLiftResponseRecord {
  return { ...row };
}

export class PrismaRideLiftResponseRepository implements RideLiftResponseRepository {
  constructor(private readonly db: PrismaClient) {}

  async findRequestGate(rideRequestId: string): Promise<RideLiftRequestGate | null> {
    const row = await this.db.rideRequest.findUnique({
      where: { id: rideRequestId },
      select: {
        id: true,
        requesterUserId: true,
        status: true,
        expiresAt: true,
        audienceScope: true,
        communityAudiences: { select: { communityId: true } },
        athletesCommunityAudiences: { select: { athletesCommunityId: true } },
      },
    });
    if (!row) return null;
    return {
      id: row.id,
      requesterUserId: row.requesterUserId,
      status: row.status,
      expiresAt: row.expiresAt,
      audienceScope: row.audienceScope,
      communityIds: row.communityAudiences.map((audience) => audience.communityId),
      athletesCommunityIds: row.athletesCommunityAudiences.map(
        (audience) => audience.athletesCommunityId,
      ),
    };
  }

  async activeCommunityIds(userId: string, communityIds: readonly string[]): Promise<string[]> {
    if (communityIds.length === 0) return [];
    const rows = await this.db.communityMembership.findMany({
      where: {
        userId,
        communityId: { in: [...communityIds] },
        leftAt: null,
        community: { status: "ACTIVE" },
      },
      select: { communityId: true },
    });
    return rows.map((row) => row.communityId);
  }

  async activeAthletesCommunityIds(
    userId: string,
    athletesCommunityIds: readonly string[],
  ): Promise<string[]> {
    if (athletesCommunityIds.length === 0) return [];
    const rows = await this.db.athletesMembership.findMany({
      where: {
        userId,
        athletesCommunityId: { in: [...athletesCommunityIds] },
        leftAt: null,
        athletesCommunity: { status: "ACTIVE" },
      },
      select: { athletesCommunityId: true },
    });
    return rows.map((row) => row.athletesCommunityId);
  }

  async findResponseByResponder(
    rideRequestId: string,
    responderUserId: string,
  ): Promise<RideLiftResponseRecord | null> {
    const row = await this.db.rideRequestLiftResponse.findUnique({
      where: { rideRequestId_responderUserId: { rideRequestId, responderUserId } },
      select: responseSelect,
    });
    return row ? toRecord(row) : null;
  }

  async findResponseById(
    rideRequestId: string,
    responseId: string,
  ): Promise<RideLiftResponseRecord | null> {
    const row = await this.db.rideRequestLiftResponse.findFirst({
      where: { id: responseId, rideRequestId },
      select: responseSelect,
    });
    return row ? toRecord(row) : null;
  }

  async listResponses(rideRequestId: string): Promise<RideLiftResponseRecord[]> {
    const rows = await this.db.rideRequestLiftResponse.findMany({
      where: { rideRequestId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: responseSelect,
    });
    return rows.map(toRecord);
  }

  async createPending(
    rideRequestId: string,
    responderUserId: string,
  ): Promise<RideLiftCreateResult> {
    try {
      const row = await this.db.rideRequestLiftResponse.create({
        data: { rideRequestId, responderUserId, status: "PENDING" },
        select: responseSelect,
      });
      return { ok: true, response: toRecord(row) };
    } catch (error) {
      // The unique (rideRequestId, responderUserId) index is the one-response-per-responder guard.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        return { ok: false, code: "RIDE_LIFT_RESPONSE_EXISTS" };
      }
      throw error;
    }
  }

  async withdrawPending(
    rideRequestId: string,
    responderUserId: string,
  ): Promise<RideLiftResolveResult> {
    const now = new Date();
    const updated = await this.db.rideRequestLiftResponse.updateMany({
      where: { rideRequestId, responderUserId, status: "PENDING" },
      data: { status: "WITHDRAWN", resolvedAt: now },
    });
    const row = await this.db.rideRequestLiftResponse.findUnique({
      where: { rideRequestId_responderUserId: { rideRequestId, responderUserId } },
      select: responseSelect,
    });
    if (!row) return { ok: false, code: "RIDE_LIFT_RESPONSE_NOT_FOUND" };
    if (updated.count === 0) return { ok: false, code: "RIDE_LIFT_RESPONSE_NOT_PENDING" };
    return { ok: true, response: toRecord(row) };
  }

  async resolveForOwner(input: {
    readonly rideRequestId: string;
    readonly ownerUserId: string;
    readonly responseId: string;
    readonly action: "ACCEPT" | "DECLINE";
    readonly now: Date;
  }): Promise<RideLiftResolveResult> {
    return this.db.$transaction(async (tx) => {
      // Lock the request row first. Owner match, accept and the MATCHED transition all serialize
      // on this row, so two racing accepts cannot both succeed.
      const locked = await tx.$queryRaw<
        Array<{ id: string; requesterUserId: string; status: string; expiresAt: Date }>
      >`SELECT "id", "requesterUserId", "status", "expiresAt" FROM "RideRequest" WHERE "id" = ${input.rideRequestId} FOR UPDATE`;
      const request = locked[0];
      if (!request) return failure("RIDE_REQUEST_NOT_FOUND");
      if (request.requesterUserId !== input.ownerUserId)
        return failure("RIDE_REQUEST_MANAGE_FORBIDDEN");

      const current = await tx.rideRequestLiftResponse.findFirst({
        where: { id: input.responseId, rideRequestId: input.rideRequestId },
        select: responseSelect,
      });
      if (!current) return failure("RIDE_LIFT_RESPONSE_NOT_FOUND");
      if (current.status !== "PENDING") return failure("RIDE_LIFT_RESPONSE_NOT_PENDING");

      if (input.action === "DECLINE") {
        const row = await tx.rideRequestLiftResponse.update({
          where: { id: current.id },
          data: { status: "DECLINED", resolvedAt: input.now },
          select: responseSelect,
        });
        return { ok: true, response: toRecord(row) };
      }

      if (request.status === "MATCHED") return failure("RIDE_LIFT_REQUEST_ALREADY_MATCHED");
      if (request.status !== "OPEN" || request.expiresAt <= input.now)
        return failure("RIDE_REQUEST_NOT_MUTABLE");

      const accepted = await tx.rideRequestLiftResponse.update({
        where: { id: current.id },
        data: { status: "ACCEPTED", resolvedAt: input.now },
        select: responseSelect,
      });
      await tx.rideRequestLiftResponse.updateMany({
        where: { rideRequestId: input.rideRequestId, status: "PENDING", id: { not: current.id } },
        data: { status: "SUPERSEDED", resolvedAt: input.now },
      });
      await tx.rideRequest.update({
        where: { id: input.rideRequestId },
        data: { status: "MATCHED" },
      });
      return { ok: true, response: toRecord(accepted) };
    });
  }
}

function failure(code: RideErrorCode): RideLiftResolveResult {
  return { ok: false, code };
}
