import type { Prisma } from "@hooma/database";
import { type PrismaClient } from "@hooma/database";
import type { RideLiftResponseReceipt } from "@hooma/contracts/rides";
import type { RideErrorCode } from "../domain/ride-error.js";
import type {
  RideLiftResponseRecord,
  RideLiftResponseRepository,
  RideLiftWriteResult,
} from "../application/ride-lift-response.repository.js";
import {
  lockRideRequest,
  publicRideRequestSelect,
  serializePublicRideRequest,
} from "./prisma-ride.repository.js";
import {
  isRequestAudienceVisibleToViewer,
  type RideRequestAudienceTarget,
} from "./prisma-ride-reference.readers.js";

const responseSelect = {
  id: true,
  rideRequestId: true,
  responderUserId: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  resolvedAt: true,
} as const;

const audienceSelect = {
  requesterUserId: true,
  audienceScope: true,
  communityAudiences: { select: { communityId: true } },
  athletesCommunityAudiences: { select: { athletesCommunityId: true } },
} as const;

const receiptRequestSelect = { ...publicRideRequestSelect, ...audienceSelect } as const;

type AudienceRow = {
  requesterUserId: string;
  audienceScope: RideRequestAudienceTarget["audienceScope"];
  communityAudiences: Array<{ communityId: string }>;
  athletesCommunityAudiences: Array<{ athletesCommunityId: string }>;
};

/** Thrown inside a transaction to roll back every earlier write of a lost race. */
class LiftRollback extends Error {
  constructor(readonly code: RideErrorCode) {
    super(code);
  }
}

function audienceTarget(row: AudienceRow): RideRequestAudienceTarget {
  return {
    audienceScope: row.audienceScope,
    requesterUserId: row.requesterUserId,
    communityIds: row.communityAudiences.map((audience) => audience.communityId),
    athletesCommunityIds: row.athletesCommunityAudiences.map(
      (audience) => audience.athletesCommunityId,
    ),
  };
}

function failure(code: RideErrorCode): RideLiftWriteResult {
  return { ok: false, code };
}

/**
 * Fresh database time, read inside the transaction. Lock waits (request row, membership rows) can
 * outlast the request deadline, so expiry is decided here, immediately before the write, never
 * against a time captured before the transaction began.
 */
async function transactionNow(tx: Pick<Prisma.TransactionClient, "$queryRaw">): Promise<Date> {
  const [row] = await tx.$queryRaw<Array<{ now: Date }>>`SELECT clock_timestamp() AS now`;
  return row!.now;
}

export class PrismaRideLiftResponseRepository implements RideLiftResponseRepository {
  constructor(private readonly db: PrismaClient) {}

  async findRequestOwner(rideRequestId: string): Promise<string | null> {
    const row = await this.db.rideRequest.findUnique({
      where: { id: rideRequestId },
      select: { requesterUserId: true },
    });
    return row?.requesterUserId ?? null;
  }

  async canViewerSeeRequest(rideRequestId: string, viewerUserId: string): Promise<boolean> {
    const row = await this.db.rideRequest.findUnique({
      where: { id: rideRequestId },
      select: audienceSelect,
    });
    return row
      ? isRequestAudienceVisibleToViewer(this.db, audienceTarget(row), viewerUserId)
      : false;
  }

  async findResponseByResponder(
    rideRequestId: string,
    responderUserId: string,
  ): Promise<RideLiftResponseRecord | null> {
    return this.db.rideRequestLiftResponse.findUnique({
      where: { rideRequestId_responderUserId: { rideRequestId, responderUserId } },
      select: responseSelect,
    });
  }

  listResponses(rideRequestId: string): Promise<RideLiftResponseRecord[]> {
    return this.db.rideRequestLiftResponse.findMany({
      where: { rideRequestId },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: responseSelect,
    });
  }

  async createPending(input: {
    readonly rideRequestId: string;
    readonly responderUserId: string;
  }): Promise<RideLiftWriteResult> {
    return this.db.$transaction(async (tx) => {
      // Same canonical lock the owner lifecycle and audience edits use: create, cancel, manual
      // match and audience edits for this request serialize here.
      const locked = await lockRideRequest(tx, input.rideRequestId);
      if (!locked) return failure("RIDE_REQUEST_NOT_FOUND");
      if (locked.requesterUserId === input.responderUserId)
        return failure("RIDE_LIFT_RESPONSE_SELF_FORBIDDEN");
      if (locked.status !== "OPEN" || locked.expiresAt <= (await transactionNow(tx)))
        return failure("RIDE_REQUEST_NOT_MUTABLE");

      const row = await tx.rideRequest.findUniqueOrThrow({
        where: { id: input.rideRequestId },
        select: audienceSelect,
      });
      const visible = await isRequestAudienceVisibleToViewer(
        tx,
        audienceTarget(row),
        input.responderUserId,
        { lockMemberships: true },
      );
      if (!visible) return failure("RIDE_REQUEST_NOT_FOUND");

      const existing = await tx.rideRequestLiftResponse.findUnique({
        where: {
          rideRequestId_responderUserId: {
            rideRequestId: input.rideRequestId,
            responderUserId: input.responderUserId,
          },
        },
        select: { id: true },
      });
      if (existing) return failure("RIDE_LIFT_RESPONSE_EXISTS");
      // Every blocking lock is behind us: re-decide expiry on a fresh clock right before the write.
      if (locked.expiresAt <= (await transactionNow(tx)))
        return failure("RIDE_REQUEST_NOT_MUTABLE");
      const created = await tx.rideRequestLiftResponse.create({
        data: {
          rideRequestId: input.rideRequestId,
          responderUserId: input.responderUserId,
          status: "PENDING",
        },
        select: responseSelect,
      });
      return { ok: true, response: created };
    });
  }

  async withdrawPending(
    rideRequestId: string,
    responderUserId: string,
  ): Promise<RideLiftWriteResult> {
    // The PENDING guard is the write's own condition: it cannot overwrite an accept or decline.
    const changed = await this.db.rideRequestLiftResponse.updateMany({
      where: { rideRequestId, responderUserId, status: "PENDING" },
      data: { status: "WITHDRAWN", resolvedAt: new Date() },
    });
    const row = await this.db.rideRequestLiftResponse.findUnique({
      where: { rideRequestId_responderUserId: { rideRequestId, responderUserId } },
      select: responseSelect,
    });
    if (!row) return failure("RIDE_LIFT_RESPONSE_NOT_FOUND");
    if (changed.count === 0) return failure("RIDE_LIFT_RESPONSE_NOT_PENDING");
    return { ok: true, response: row };
  }

  async resolveForOwner(input: {
    readonly rideRequestId: string;
    readonly ownerUserId: string;
    readonly responseId: string;
    readonly action: "ACCEPT" | "DECLINE";
  }): Promise<RideLiftWriteResult> {
    try {
      return await this.db.$transaction(async (tx) => {
        const locked = await lockRideRequest(tx, input.rideRequestId);
        if (!locked) return failure("RIDE_REQUEST_NOT_FOUND");
        if (locked.requesterUserId !== input.ownerUserId)
          return failure("RIDE_REQUEST_MANAGE_FORBIDDEN");

        const current = await tx.rideRequestLiftResponse.findFirst({
          where: { id: input.responseId, rideRequestId: input.rideRequestId },
          select: responseSelect,
        });
        if (!current) return failure("RIDE_LIFT_RESPONSE_NOT_FOUND");
        if (current.status !== "PENDING") return failure("RIDE_LIFT_RESPONSE_NOT_PENDING");

        const resolve = (status: "ACCEPTED" | "DECLINED", resolvedAt = new Date()) =>
          tx.rideRequestLiftResponse.updateMany({
            where: { id: current.id, status: "PENDING" },
            data: { status, resolvedAt },
          });
        const reload = () =>
          tx.rideRequestLiftResponse.findUniqueOrThrow({
            where: { id: current.id },
            select: responseSelect,
          });

        if (input.action === "DECLINE") {
          if ((await resolve("DECLINED")).count !== 1)
            return failure("RIDE_LIFT_RESPONSE_NOT_PENDING");
          return { ok: true, response: await reload() };
        }

        // Accept: every condition is evaluated here, under the request lock, at commit time.
        if (locked.status === "MATCHED") return failure("RIDE_LIFT_REQUEST_ALREADY_MATCHED");
        if (locked.status !== "OPEN" || locked.expiresAt <= (await transactionNow(tx)))
          return failure("RIDE_REQUEST_NOT_MUTABLE");
        const row = await tx.rideRequest.findUniqueOrThrow({
          where: { id: input.rideRequestId },
          select: audienceSelect,
        });
        const stillEligible = await isRequestAudienceVisibleToViewer(
          tx,
          audienceTarget(row),
          current.responderUserId,
          { lockMemberships: true },
        );
        if (!stillEligible) return failure("RIDE_LIFT_RESPONDER_UNAVAILABLE");

        // Lock order stays request -> membership -> reply. The reply row lock can itself wait
        // (a concurrent withdrawal does not take the request lock), so it is taken first and the
        // deadline is decided on a fresh wall clock only after every wait, at the write boundary.
        // Every reply of this request is locked in id order, so the accept and supersede writes
        // below cannot wait after the clock is read.
        await tx.$queryRaw`SELECT id FROM "RideRequestLiftResponse" WHERE "rideRequestId" = ${input.rideRequestId} ORDER BY id FOR UPDATE`;
        const acceptedAt = await transactionNow(tx);
        if (locked.expiresAt <= acceptedAt) return failure("RIDE_REQUEST_NOT_MUTABLE");
        if ((await resolve("ACCEPTED", acceptedAt)).count !== 1)
          return failure("RIDE_LIFT_RESPONSE_NOT_PENDING");
        await tx.rideRequestLiftResponse.updateMany({
          where: { rideRequestId: input.rideRequestId, status: "PENDING", id: { not: current.id } },
          data: { status: "SUPERSEDED", resolvedAt: acceptedAt },
        });
        const matched = await tx.rideRequest.updateMany({
          where: { id: input.rideRequestId, status: "OPEN" },
          data: { status: "MATCHED" },
        });
        if (matched.count !== 1) throw new LiftRollback("RIDE_LIFT_REQUEST_ALREADY_MATCHED");
        return { ok: true, response: await reload() };
      });
    } catch (error) {
      if (error instanceof LiftRollback) return failure(error.code);
      throw error;
    }
  }

  async findReceipt(
    responderUserId: string,
    rideRequestId: string,
  ): Promise<RideLiftResponseReceipt | null> {
    const row = await this.db.rideRequestLiftResponse.findUnique({
      where: { rideRequestId_responderUserId: { rideRequestId, responderUserId } },
      select: { ...responseSelect, rideRequest: { select: receiptRequestSelect } },
    });
    return row ? this.toReceipt(row, responderUserId) : null;
  }

  async listReceipts(responderUserId: string, limit: number): Promise<RideLiftResponseReceipt[]> {
    const rows = await this.db.rideRequestLiftResponse.findMany({
      where: { responderUserId },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: limit,
      select: { ...responseSelect, rideRequest: { select: receiptRequestSelect } },
    });
    const receipts: RideLiftResponseReceipt[] = [];
    for (const row of rows) {
      const receipt = await this.toReceipt(row, responderUserId);
      if (receipt) receipts.push(receipt);
    }
    return receipts;
  }

  /** A receipt exists only while the responder can still see the request's audience. */
  private async toReceipt(
    row: RideLiftResponseRecord & {
      rideRequest: Prisma.RideRequestGetPayload<{ select: typeof receiptRequestSelect }>;
    },
    responderUserId: string,
  ): Promise<RideLiftResponseReceipt | null> {
    const visible = await isRequestAudienceVisibleToViewer(
      this.db,
      audienceTarget(row.rideRequest),
      responderUserId,
    );
    if (!visible) return null;
    const request = serializePublicRideRequest(row.rideRequest);
    return {
      id: row.id,
      rideRequestId: row.rideRequestId,
      status: row.status,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
      resolvedAt: row.resolvedAt?.toISOString() ?? null,
      request: {
        id: request.id,
        status: request.status,
        destination: request.destination,
        pickupAreaLabel: request.pickupAreaLabel,
        desiredDepartureAt: request.desiredDepartureAt,
        passengerCount: request.passengerCount,
      },
    };
  }
}
