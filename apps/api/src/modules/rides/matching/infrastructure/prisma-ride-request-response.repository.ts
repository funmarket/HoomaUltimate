import { enqueueRideNotices } from "../../shared/infrastructure/ride-lifecycle-outbox.js";
import { activeCommunityMemberWhere, createRideEligibility } from "@hooma/database";
import { isSelectedResponseLive } from "@hooma/domain/rides";
import type { PrismaClient } from "@hooma/database";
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
  RideSharedPickup,
} from "../application/ride-request-response.repository.js";
import { rideTeamsFromRow } from "../../requests/infrastructure/ride-request-rows.js";
import { RideError } from "../../shared/domain/ride-error.js";
import {
  canTransitionRideRequestResponseStatus,
  isDriverSelectionRequest,
} from "../../shared/domain/ride-request-response-policy.js";
import {
  publicRideRequestSelect,
  serializePublicRideRequest,
} from "../../requests/infrastructure/ride-request-rows.js";
import {
  lockRideRequest,
  markRideRequestMatched,
} from "../../requests/infrastructure/ride-request-state.js";
import { communityRequestAudienceWhere } from "../../shared/infrastructure/ride-community-audience.js";

const responseSelect = {
  id: true,
  rideRequestId: true,
  driverUserId: true,
  status: true,
  createdAt: true,
  respondedAt: true,
  meetingPointSharedAt: true,
  driverConfirmedPickupAt: true,
  passengerConfirmedPickupAt: true,
} as const;

type ResponseRow = {
  readonly id: string;
  readonly rideRequestId: string;
  readonly driverUserId: string;
  readonly status: RideRequestResponseStatus;
  readonly createdAt: Date;
  readonly respondedAt: Date | null;
  readonly meetingPointSharedAt: Date | null;
  readonly driverConfirmedPickupAt: Date | null;
  readonly passengerConfirmedPickupAt: Date | null;
};

function serializeResponse(row: ResponseRow): RideRequestResponse {
  return {
    id: row.id,
    rideRequestId: row.rideRequestId,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    respondedAt: row.respondedAt?.toISOString() ?? null,
    meetingPointShared: row.meetingPointSharedAt !== null,
    driverConfirmedPickupAt: row.driverConfirmedPickupAt?.toISOString() ?? null,
    passengerConfirmedPickupAt: row.passengerConfirmedPickupAt?.toISOString() ?? null,
  };
}

type DriverLinkRequest = {
  readonly id: string;
  readonly status: string;
  readonly expiresAt: Date;
  readonly audienceScope: string;
  readonly requesterUserId: string;
};

type ActiveMembers = { readonly memberships: readonly { readonly userId: string }[] };

function detailPath(request: { readonly id: string }): string {
  return `/rides/requests/${encodeURIComponent(request.id)}`;
}

/** Which of these Requests' own requesters are still active members of the selected group. */
function activeRequesterMemberships(requests: readonly DriverLinkRequest[]) {
  const userIds = [...new Set(requests.map(({ requesterUserId }) => requesterUserId))];
  return {
    memberships: {
      where: { userId: { in: userIds }, leftAt: null },
      select: { userId: true },
    },
  } as const;
}

export class PrismaRideRequestResponseRepository implements RideRequestResponseRepository {
  constructor(private readonly db: PrismaClient) {}

  async getRespondableRequest(rideRequestId: string): Promise<RideRespondableRequest | null> {
    const row = await this.db.rideRequest.findUnique({
      where: { id: rideRequestId },
      select: {
        id: true,
        requesterUserId: true,
        status: true,
        expiresAt: true,
        desiredDepartureAt: true,
        audienceScope: true,
        invitedDriverUserId: true,
        matchDayLeg: true,
        endpointPolicy: true,
        teamAName: true,
        teamBName: true,
      },
    });
    if (!row) return null;
    const { teamAName, teamBName, ...request } = row;
    return { ...request, teams: rideTeamsFromRow({ teamAName, teamBName }) };
  }

  async canUseCoordination(input: {
    readonly responseId: string;
    readonly viewerUserId: string;
  }): Promise<boolean> {
    const counterpart = await createRideEligibility(this.db).resolveLiveSelectedCounterpart(
      input.responseId,
      input.viewerUserId,
    );
    return counterpart !== null;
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
      where: {
        driverUserId,
        // A live selection: this driver's response accepted on a still MATCHED Request.
        ...(query.selection === "active"
          ? { status: "ACCEPTED" as const, rideRequest: { status: "MATCHED" as const } }
          : {}),
      },
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: query.limit + 1,
      ...(query.responseCursor ? { cursor: { id: query.responseCursor }, skip: 1 } : {}),
      select: {
        ...responseSelect,
        rideRequest: { select: { ...publicRideRequestSelect, requesterUserId: true } },
      },
    });
    const page = rows.slice(0, query.limit);
    const links = await this.detailHrefs(page, driverUserId);
    return {
      items: page.map((row) => ({
        ...serializeResponse(row),
        request: serializePublicRideRequest(row.rideRequest),
        detailHref: links.get(row.rideRequest.id) ?? null,
      })),
      nextCursor: rows.length > query.limit ? (rows[query.limit - 1]?.id ?? null) : null,
    };
  }

  /**
   * Where the driver may open this Request now. An open Request has a detail route, and so does a live
   * selection of this driver (to reopen the private card). A Global one
   * is public; a Community one needs a Community the driver and the requester are both active in, and
   * with none there is no link rather than a guessed or broadened one. The whole page is resolved with at
   * most one read per audience table, never one per row.
   */
  private async detailHrefs(
    rows: readonly {
      readonly status: RideRequestResponseStatus;
      readonly rideRequest: DriverLinkRequest;
    }[],
    driverUserId: string,
  ): Promise<ReadonlyMap<string, string>> {
    const links = new Map<string, string>();
    const targeted: DriverLinkRequest[] = [];
    const now = new Date();
    for (const { status, rideRequest: request } of rows) {
      // The selected driver reopens the private coordination card for as long as the selection is live.
      const live = isSelectedResponseLive({
        responseStatus: status,
        requestStatus: request.status,
      });
      if (!live && (request.status !== "OPEN" || request.expiresAt <= now)) continue;
      if (live || request.audienceScope !== "COMMUNITY") links.set(request.id, detailPath(request));
      else targeted.push(request);
    }
    if (!targeted.length) return links;

    const communities = await this.db.rideRequestCommunityAudience.findMany({
      where: {
        rideRequestId: { in: targeted.map(({ id }) => id) },
        community: { status: "ACTIVE", ...activeCommunityMemberWhere(driverUserId) },
      },
      orderBy: [{ createdAt: "asc" }, { communityId: "asc" }],
      select: {
        rideRequestId: true,
        communityId: true,
        community: { select: activeRequesterMemberships(targeted) },
      },
    });
    const requesters = new Map(targeted.map((request) => [request.id, request.requesterUserId]));
    const requesterIn = (rideRequestId: string, group: ActiveMembers) =>
      group.memberships.some(({ userId }) => userId === requesters.get(rideRequestId));
    for (const { rideRequestId, communityId, community } of communities) {
      if (links.has(rideRequestId) || !requesterIn(rideRequestId, community)) continue;
      links.set(
        rideRequestId,
        `${detailPath({ id: rideRequestId })}?community=${encodeURIComponent(communityId)}`,
      );
    }

    const remaining = targeted.filter(({ id }) => !links.has(id));
    if (!remaining.length) return links;
    const athletes = await this.db.rideRequestAthletesAudience.findMany({
      where: {
        rideRequestId: { in: remaining.map(({ id }) => id) },
        athletesCommunity: {
          status: "ACTIVE",
          memberships: { some: { userId: driverUserId, leftAt: null } },
        },
      },
      orderBy: { athletesCommunityId: "asc" },
      select: {
        rideRequestId: true,
        athletesCommunityId: true,
        athletesCommunity: { select: activeRequesterMemberships(remaining) },
      },
    });
    for (const { rideRequestId, athletesCommunityId, athletesCommunity } of athletes) {
      if (links.has(rideRequestId) || !requesterIn(rideRequestId, athletesCommunity)) continue;
      links.set(
        rideRequestId,
        `${detailPath({ id: rideRequestId })}?community=${encodeURIComponent(athletesCommunityId)}&kind=ATHLETES`,
      );
    }
    return links;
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
      if (
        request.requesterUserId === input.driverUserId ||
        !isDriverSelectionRequest(request) ||
        (request.audienceScope === "DRIVER" && request.invitedDriverUserId !== input.driverUserId)
      ) {
        throw new RideError(
          "RIDE_REQUEST_RESPONSE_FORBIDDEN",
          "This Ride request does not accept your response",
        );
      }
      if (request.status !== "OPEN" || request.expiresAt <= now) {
        throw new RideError("RIDE_REQUEST_NOT_MUTABLE", "This Ride request is no longer open");
      }

      // A driver may reply only to an open Request they can already see: the existing Request visibility
      // rule, which also judges expiry when it runs, immediately before the save.
      if (request.audienceScope === "COMMUNITY") {
        const visible = await tx.rideRequest.findFirst({
          where: communityRequestAudienceWhere({
            viewerUserId: input.driverUserId,
            rideRequestId: input.rideRequestId,
          }),
          select: { id: true },
        });
        if (!visible) {
          throw new RideError(
            "RIDE_REQUEST_RESPONSE_FORBIDDEN",
            "This Ride request does not accept your response",
          );
        }
      }

      const created = await tx.rideRequestDriverResponse.create({
        data: { rideRequestId: input.rideRequestId, driverUserId: input.driverUserId },
        select: responseSelect,
      });
      await enqueueRideNotices(tx, [
        {
          type: "RIDE_RESPONSE_RECEIVED",
          contextType: "RIDE_REQUEST_RESPONSE",
          contextId: request.id,
          responseId: created.id,
          recipientUserId: request.requesterUserId,
          actorUserId: input.driverUserId,
          transitionId: `response:${created.id}:OFFERED`,
          occurredAt: created.createdAt.toISOString(),
        },
      ]);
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

      const decided = await tx.rideRequestDriverResponse.update({
        where: { id: response.id },
        data: { status: input.decision, respondedAt: now },
        select: responseSelect,
      });
      const rejected =
        input.decision === "ACCEPTED"
          ? await tx.rideRequestDriverResponse.updateManyAndReturn({
              where: {
                rideRequestId: input.rideRequestId,
                status: "OFFERED",
                id: { not: response.id },
              },
              data: { status: "REJECTED", respondedAt: now },
              select: { id: true, driverUserId: true, status: true },
            })
          : [];
      if (input.decision === "ACCEPTED") {
        await markRideRequestMatched(tx, request);
      }
      await enqueueRideNotices(
        tx,
        [decided, ...rejected].map((row) => ({
          type: row.status === "ACCEPTED" ? "RIDE_DRIVER_SELECTED" : "RIDE_RESPONSE_REJECTED",
          contextType: "RIDE_REQUEST_RESPONSE",
          contextId: request.id,
          responseId: row.id,
          recipientUserId: row.driverUserId,
          actorUserId: request.requesterUserId,
          transitionId: `response:${row.id}:${row.status}`,
          occurredAt: now.toISOString(),
        })),
      );
      return serializeResponse(decided);
    });
  }

  async setMeetingPointShared(input: {
    readonly rideRequestId: string;
    readonly responseId: string;
    readonly requesterUserId: string;
    readonly shared: boolean;
  }): Promise<RideRequestResponse> {
    return this.db.$transaction(async (tx) => {
      // Same Request lock as decide, cancel, complete and pickup edits: one winner, no interleaving.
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
      const live = isSelectedResponseLive({
        responseStatus: response.status,
        requestStatus: request.status,
      });
      if (!live) {
        // Revoking a share that is already gone is harmless; sharing needs a live selection.
        if (!input.shared && response.meetingPointSharedAt === null)
          return serializeResponse(response);
        if (!input.shared) {
          const cleared = await tx.rideRequestDriverResponse.update({
            where: { id: response.id },
            data: { meetingPointSharedAt: null },
            select: responseSelect,
          });
          return serializeResponse(cleared);
        }
        throw new RideError(
          "RIDE_REQUEST_RESPONSE_NOT_AVAILABLE",
          "Only the selected driver of a live Request can be given the pickup",
        );
      }
      if (input.shared) {
        const pickup = await tx.rideRequest.findUnique({
          where: { id: input.rideRequestId },
          select: { pickupLocationLabel: true, pickupLatitude: true, pickupLongitude: true },
        });
        if (!pickup?.pickupLocationLabel || !pickup.pickupLatitude || !pickup.pickupLongitude) {
          throw new RideError(
            "RIDE_REQUEST_PICKUP_NOT_SAVED",
            "Save a pickup location before sharing it",
          );
        }
      }
      // Sharing again keeps the original consent time; revoking clears it.
      const updated = await tx.rideRequestDriverResponse.update({
        where: { id: response.id },
        data: {
          meetingPointSharedAt: input.shared ? (response.meetingPointSharedAt ?? new Date()) : null,
        },
        select: responseSelect,
      });
      return serializeResponse(updated);
    });
  }

  async setPickupConfirmation(input: {
    readonly rideRequestId: string;
    readonly responseId: string;
    readonly actorUserId: string;
    readonly confirmed: boolean;
  }): Promise<RideRequestResponse> {
    return this.db.$transaction(async (tx) => {
      // The Request lock is the one lifecycle lock for selection, cancel, completion and pickup edits.
      const request = await lockRideRequest(tx, input.rideRequestId);
      const response = request
        ? await tx.rideRequestDriverResponse.findFirst({
            where: { id: input.responseId, rideRequestId: input.rideRequestId },
            select: responseSelect,
          })
        : null;
      const side =
        request && response
          ? response.driverUserId === input.actorUserId
            ? "driverConfirmedPickupAt"
            : request.requesterUserId === input.actorUserId
              ? "passengerConfirmedPickupAt"
              : null
          : null;
      if (
        !request ||
        !response ||
        !side ||
        !isSelectedResponseLive({
          responseStatus: response.status,
          requestStatus: request.status,
        })
      ) {
        throw new RideError(
          "RIDE_PICKUP_NOT_AVAILABLE",
          "Pickup can be confirmed only by the driver or passenger of a live selection",
        );
      }
      const current = response[side];
      if (input.confirmed ? current !== null : current === null) {
        return serializeResponse(response);
      }
      const updated = await tx.rideRequestDriverResponse.update({
        where: { id: response.id },
        data: { [side]: input.confirmed ? new Date() : null },
        select: responseSelect,
      });
      return serializeResponse(updated);
    });
  }

  async getSharedPickup(input: {
    readonly rideRequestId: string;
    readonly driverUserId: string;
  }): Promise<RideSharedPickup | null> {
    // One consistent snapshot of the response and the Request, so a concurrent revoke, cancel or
    // pickup edit can never pair a stale consent with a newer pickup.
    return this.db.$transaction(
      async (tx) => {
        const row = await tx.rideRequestDriverResponse.findUnique({
          where: {
            rideRequestId_driverUserId: {
              rideRequestId: input.rideRequestId,
              driverUserId: input.driverUserId,
            },
          },
          select: {
            status: true,
            meetingPointSharedAt: true,
            rideRequest: {
              select: {
                status: true,
                pickupLocationLabel: true,
                pickupLatitude: true,
                pickupLongitude: true,
              },
            },
          },
        });
        if (
          !row ||
          row.meetingPointSharedAt === null ||
          !isSelectedResponseLive({
            responseStatus: row.status,
            requestStatus: row.rideRequest.status,
          })
        ) {
          return null;
        }
        const { pickupLocationLabel, pickupLatitude, pickupLongitude } = row.rideRequest;
        if (!pickupLocationLabel || !pickupLatitude || !pickupLongitude) return null;
        return {
          label: pickupLocationLabel,
          latitude: pickupLatitude.toNumber(),
          longitude: pickupLongitude.toNumber(),
          sharedAt: row.meetingPointSharedAt,
        };
      },
      { isolationLevel: "RepeatableRead" },
    );
  }
}
