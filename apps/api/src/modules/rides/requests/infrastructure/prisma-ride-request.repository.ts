import type { RequestResponses } from "./request-responses.js";
import { resolveAudienceForWrite } from "./ride-request-audience.js";
import {
  ownerRideRequestDetailSelect,
  ownerRideRequestSelect,
  publicRideRequestDetailSelect,
  publicRideRequestSelect,
  requestCompensationData,
  rideRequestDestinationSummary,
  rideTeamsData,
  serializeCommunityRideRequest,
  serializeOwnerRideRequest,
  serializePublicRideRequest,
} from "./ride-request-rows.js";
import { lockRideRequest } from "./ride-request-state.js";
import {
  claimRideCreation,
  rideCreationData,
} from "../../shared/infrastructure/ride-creation-rows.js";
import {
  rideDestinationData,
  storedDestination,
  storedPickup,
} from "../../shared/infrastructure/ride-endpoint-rows.js";
import { enqueueRideNotices } from "../../shared/infrastructure/ride-lifecycle-outbox.js";
import { Prisma, createRideEligibility, type PrismaClient } from "@hooma/database";
import type {
  PublicRideRequest,
  PublicRideRequestList,
  RideMineListQuery,
  RideCommunityBoardFeed,
  RideCommunityKind,
  RideRequestCommunityFeed,
  RideRequestForOwner,
  RideRequestForOwnerList,
  RideRequestStatus,
} from "@hooma/contracts/rides";
import type {
  RideCommunityRequestListInput,
  RideRequestCreateRecord,
  RideRequestJourneyState,
  RideRequestListInput,
  RideRequestRepository,
  RideRequestUpdateRecord,
} from "../application/ride-request.repository.js";
import { communityRequestAudienceWhere } from "../../shared/infrastructure/ride-community-audience.js";
import { rideRequestDestinationMapLocation } from "../../shared/infrastructure/ride-destination-map-location.js";
import { assertRideRequestStatusTransition } from "../../shared/domain/ride-policy.js";

export class PrismaRideRequestRepository implements RideRequestRepository {
  constructor(
    private readonly db: PrismaClient,
    private readonly responses: RequestResponses,
  ) {}

  async listPublic(input: RideRequestListInput): Promise<PublicRideRequestList> {
    const rows = await this.db.rideRequest.findMany({
      where: {
        audienceScope: "GLOBAL",
        status: "OPEN",
        ...(input.context ? { context: input.context } : {}),
        expiresAt: { gt: new Date() },
        ...(input.from ? { desiredDepartureAt: { gte: input.from } } : {}),
        ...(input.eventId ? { eventId: input.eventId } : {}),
        ...(input.destinationPlaceId ? { destinationPlaceId: input.destinationPlaceId } : {}),
      },
      orderBy: [{ desiredDepartureAt: "asc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: publicRideRequestSelect,
    });

    return {
      items: rows.slice(0, input.limit).map(serializePublicRideRequest),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  async listForCommunity(input: RideCommunityRequestListInput): Promise<RideRequestCommunityFeed> {
    const rows = await this.db.rideRequest.findMany({
      where: communityRequestAudienceWhere({
        viewerUserId: input.viewerUserId,
        communityId: input.communityId,
        ...(input.kind ? { kind: input.kind } : {}),
      }),
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: publicRideRequestSelect,
    });

    return {
      items: rows.slice(0, input.limit).map(serializeCommunityRideRequest),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  async listForCommunityBoard(
    input: Omit<RideCommunityRequestListInput, "cursor">,
  ): Promise<RideCommunityBoardFeed> {
    const rows = await this.db.rideRequest.findMany({
      where: communityRequestAudienceWhere({
        viewerUserId: input.viewerUserId,
        communityId: input.communityId,
        ...(input.kind ? { kind: input.kind } : {}),
      }),
      orderBy: [{ desiredDepartureAt: "asc" }, { id: "asc" }],
      take: input.limit,
      select: {
        id: true,
        eventId: true,
        destinationPlaceId: true,
        customDestinationLabel: true,
        destinationEvent: publicRideRequestSelect.destinationEvent,
        destinationPlace: publicRideRequestSelect.destinationPlace,
        pickupAreaLabel: true,
        desiredDepartureAt: true,
        passengerCount: true,
        expiresAt: true,
      },
    });

    return {
      items: rows.map((row) => {
        const destination = rideRequestDestinationSummary(row);
        const destinationLabel =
          destination.type === "EVENT"
            ? destination.title
            : destination.type === "PLACE"
              ? destination.name
              : destination.label;
        return {
          id: row.id,
          status: "OPEN",
          destinationLabel,
          pickupAreaLabel: row.pickupAreaLabel,
          desiredDepartureAt: row.desiredDepartureAt.toISOString(),
          passengerCount: row.passengerCount,
          expiresAt: row.expiresAt.toISOString(),
        };
      }),
    };
  }

  async listForRequester(
    requesterUserId: string,
    input: RideMineListQuery,
  ): Promise<RideRequestForOwnerList> {
    const rows = await this.db.rideRequest.findMany({
      where: {
        requesterUserId,
        // A live selection is a MATCHED driver-selection Request (see isSelectedResponseLive).
        ...(input.selection === "active"
          ? {
              status: "MATCHED" as const,
              OR: [
                { matchDayLeg: { not: null } },
                { endpointPolicy: { not: null } },
                { audienceScope: "DRIVER" as const },
              ],
            }
          : {}),
      },
      orderBy: [{ desiredDepartureAt: "desc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.requestCursor ? { cursor: { id: input.requestCursor }, skip: 1 } : {}),
      select: ownerRideRequestSelect,
    });

    return {
      items: rows.slice(0, input.limit).map(serializeOwnerRideRequest),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  /**
   * Prisma loads Event and Place relations in separate statements here, so a single Request detail
   * read runs in one RepeatableRead snapshot (the same pattern as the Offer map-location read):
   * audience, Request state, destination eligibility and coordinates are then one consistent view.
   */
  private readDetailSnapshot<T>(read: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.db.$transaction(read, {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
  }

  async getPublic(rideRequestId: string): Promise<PublicRideRequest | null> {
    const row = await this.readDetailSnapshot((tx) =>
      tx.rideRequest.findFirst({
        where: {
          id: rideRequestId,
          audienceScope: "GLOBAL",
          status: "OPEN",
          expiresAt: { gt: new Date() },
        },
        select: publicRideRequestDetailSelect,
      }),
    );

    return row
      ? {
          ...serializePublicRideRequest(row),
          destinationLocation: rideRequestDestinationMapLocation(row),
        }
      : null;
  }

  async getForCommunity(input: {
    communityId: string;
    viewerUserId: string;
    rideRequestId: string;
    kind?: RideCommunityKind;
  }): Promise<PublicRideRequest | null> {
    const row = await this.readDetailSnapshot((tx) =>
      tx.rideRequest.findFirst({
        where: communityRequestAudienceWhere(input),
        select: publicRideRequestDetailSelect,
      }),
    );
    return row
      ? {
          ...serializeCommunityRideRequest(row),
          destinationLocation: rideRequestDestinationMapLocation(row),
        }
      : null;
  }

  async getForInvitedDriver(
    rideRequestId: string,
    driverUserId: string,
  ): Promise<PublicRideRequest | null> {
    const row = await this.readDetailSnapshot((tx) =>
      tx.rideRequest.findFirst({
        where: {
          id: rideRequestId,
          audienceScope: "DRIVER",
          invitedDriverUserId: driverUserId,
          status: "OPEN",
          expiresAt: { gt: new Date() },
        },
        select: publicRideRequestDetailSelect,
      }),
    );
    return row
      ? {
          ...serializePublicRideRequest(row),
          destinationLocation: rideRequestDestinationMapLocation(row),
        }
      : null;
  }

  async getCommunityWhistleContext(input: {
    readonly viewerUserId: string;
    readonly rideRequestId: string;
  }) {
    const authorization = await createRideEligibility(this.db).authorizePublicOpenRequestActor(
      input.rideRequestId,
      input.viewerUserId,
    );
    return authorization ? { requesterUserId: authorization.ownerUserId } : null;
  }

  async getForRequester(
    rideRequestId: string,
    requesterUserId: string,
  ): Promise<RideRequestForOwner | null> {
    const row = await this.readDetailSnapshot((tx) =>
      tx.rideRequest.findFirst({
        where: { id: rideRequestId, requesterUserId },
        select: ownerRideRequestDetailSelect,
      }),
    );

    return row
      ? {
          ...serializeOwnerRideRequest(row),
          destinationLocation: rideRequestDestinationMapLocation(row),
        }
      : null;
  }

  async create(
    requesterUserId: string,
    input: RideRequestCreateRecord,
  ): Promise<RideRequestForOwner> {
    return claimRideCreation(() =>
      this.db.$transaction(async (tx) => {
        const audience = await resolveAudienceForWrite(tx, requesterUserId, input.audience);
        const created = await tx.rideRequest.create({
          data: {
            requesterUserId,
            context: input.context ?? "MATCHDAY",
            matchDayLeg: input.matchDayLeg ?? null,
            endpointPolicy: input.endpointPolicy ?? null,
            ...rideTeamsData(input.teams ?? null),
            ...rideDestinationData(input.destination),
            pickupAreaLabel: input.pickupAreaLabel,
            pickupLocationLabel: input.pickupLocation?.label ?? null,
            pickupLatitude: input.pickupLocation?.latitude ?? null,
            pickupLongitude: input.pickupLocation?.longitude ?? null,
            pickupPlaceId: input.pickupPlaceId ?? null,
            pickupEventId: input.pickupEventId ?? null,
            desiredDepartureAt: new Date(input.desiredDepartureAt),
            passengerCount: input.passengerCount,
            ...requestCompensationData(input.compensationTerms ?? { type: "FREE" }),
            note: input.note ?? null,
            ...rideCreationData(input.creation),
            expiresAt: new Date(input.expiresAt),
            audienceScope: audience.scope,
            invitedDriverUserId: audience.invitedDriverUserId,
            athletesAudiences: {
              create: audience.athletesCommunityIds.map((athletesCommunityId) => ({
                athletesCommunityId,
              })),
            },
            communityAudiences: {
              create: audience.communityIds.map((communityId) => ({ communityId })),
            },
          },
          select: ownerRideRequestSelect,
        });
        if (audience.invitedDriverUserId) {
          await enqueueRideNotices(tx, [
            {
              type: "RIDE_TRIP_REQUESTED",
              contextType: "RIDE_REQUEST_RESPONSE",
              contextId: created.id,
              recipientUserId: audience.invitedDriverUserId,
              actorUserId: requesterUserId,
              transitionId: `request:${created.id}:INVITED`,
              occurredAt: created.createdAt.toISOString(),
            },
          ]);
        }

        return serializeOwnerRideRequest(created);
      }),
    );
  }

  async findCreated(requesterUserId: string, creationKey: string) {
    const row = await this.db.rideRequest.findUnique({
      where: { requesterUserId_creationKey: { requesterUserId, creationKey } },
      select: { ...ownerRideRequestSelect, creationFingerprint: true },
    });
    return row
      ? { fingerprint: row.creationFingerprint, ride: serializeOwnerRideRequest(row) }
      : null;
  }

  async getJourneyState(
    rideRequestId: string,
    requesterUserId: string,
  ): Promise<RideRequestJourneyState | null> {
    const row = await this.db.rideRequest.findFirst({
      where: { id: rideRequestId, requesterUserId },
      select: {
        context: true,
        matchDayLeg: true,
        endpointPolicy: true,
        eventId: true,
        destinationPlaceId: true,
        customDestinationLabel: true,
        customDestinationLatitude: true,
        customDestinationLongitude: true,
        pickupPlaceId: true,
        pickupEventId: true,
        pickupLocationLabel: true,
        pickupLatitude: true,
        pickupLongitude: true,
      },
    });
    if (!row) return null;
    return {
      context: row.context,
      matchDayLeg: row.matchDayLeg,
      endpointPolicy: row.endpointPolicy,
      destination: storedDestination(row),
      pickup: storedPickup({
        originPlaceId: row.pickupPlaceId,
        originEventId: row.pickupEventId,
        originLocationLabel: row.pickupLocationLabel,
        originLatitude: row.pickupLatitude,
        originLongitude: row.pickupLongitude,
      }),
    };
  }

  async update(
    rideRequestId: string,
    requesterUserId: string,
    input: RideRequestUpdateRecord,
  ): Promise<RideRequestForOwner | null> {
    return this.db.$transaction(async (tx) => {
      const locked = await lockRideRequest(tx, rideRequestId);
      if (!locked || locked.requesterUserId !== requesterUserId || locked.status !== "OPEN")
        return null;
      if (locked.expiresAt <= new Date()) return null;
      // Who a one-driver Request is for is fixed when it is sent.
      if (locked.audienceScope === "DRIVER" && input.audience) return null;

      const audience = input.audience
        ? await resolveAudienceForWrite(tx, requesterUserId, input.audience)
        : null;
      if (audience) {
        await tx.rideRequestAthletesAudience.deleteMany({ where: { rideRequestId } });
        await tx.rideRequestCommunityAudience.deleteMany({ where: { rideRequestId } });
      }

      if (input.pickupLocation !== undefined) {
        // A changed saved pickup invalidates any earlier consent: the owner must share the new one.
        await this.responses.revokeSharedPickup(tx, rideRequestId);
      }

      const updated = await tx.rideRequest.update({
        where: { id: rideRequestId },
        data: {
          ...(input.destination ? rideDestinationData(input.destination) : {}),
          ...(input.teams !== undefined ? rideTeamsData(input.teams) : {}),
          ...(input.pickupAreaLabel !== undefined
            ? { pickupAreaLabel: input.pickupAreaLabel }
            : {}),
          ...(input.pickupLocation !== undefined
            ? {
                pickupLocationLabel: input.pickupLocation?.label ?? null,
                pickupLatitude: input.pickupLocation?.latitude ?? null,
                pickupLongitude: input.pickupLocation?.longitude ?? null,
                pickupPlaceId: input.pickupPlaceId ?? null,
                pickupEventId: input.pickupEventId ?? null,
              }
            : {}),
          ...(input.desiredDepartureAt !== undefined
            ? { desiredDepartureAt: new Date(input.desiredDepartureAt) }
            : {}),
          ...(input.passengerCount !== undefined ? { passengerCount: input.passengerCount } : {}),
          ...(input.context !== undefined ? { context: input.context } : {}),
          ...(input.compensationTerms !== undefined
            ? requestCompensationData(input.compensationTerms)
            : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
          ...(input.expiresAt !== undefined ? { expiresAt: new Date(input.expiresAt) } : {}),
          ...(audience
            ? {
                audienceScope: audience.scope,
                athletesAudiences: {
                  create: audience.athletesCommunityIds.map((athletesCommunityId) => ({
                    athletesCommunityId,
                  })),
                },
                communityAudiences: {
                  create: audience.communityIds.map((communityId) => ({ communityId })),
                },
              }
            : {}),
        },
        select: ownerRideRequestSelect,
      });

      return serializeOwnerRideRequest(updated);
    });
  }

  async updateStatus(
    rideRequestId: string,
    requesterUserId: string,
    status: RideRequestStatus,
  ): Promise<RideRequestForOwner | null> {
    return this.db.$transaction(async (tx) => {
      const current = await lockRideRequest(tx, rideRequestId);
      if (!current) return null;
      if (current.requesterUserId !== requesterUserId) return null;
      if (status !== "CANCELLED" && current.expiresAt <= new Date()) {
        // The one exception to expiry: a MATCHED Request whose selected driver is still ACCEPTED stays
        // the owner's to fulfil. The Worker leaves it alone for the same reason.
        const selected =
          status === "COMPLETED" &&
          current.status === "MATCHED" &&
          (await this.responses.hasSelectedDriver(tx, rideRequestId));
        if (!selected) return null;
      }

      assertRideRequestStatusTransition(current.status, status);

      const updated = await tx.rideRequest.update({
        where: { id: rideRequestId, status: current.status },
        data: { status },
        select: ownerRideRequestSelect,
      });
      // Every transition out of MATCHED (cancel, expiry, completion) ends the selected driver's access
      // to the private pickup. Cleared in the same transaction so no stale consent survives.
      await this.responses.revokeSharedPickup(tx, rideRequestId);

      if (current.status !== status && (status === "COMPLETED" || status === "CANCELLED")) {
        const drivers = await this.responses.driversToNotify(tx, rideRequestId, status);
        await enqueueRideNotices(
          tx,
          drivers.map((driverUserId) => ({
            type: status === "COMPLETED" ? "RIDE_REQUEST_FULFILLED" : "RIDE_REQUEST_CANCELLED",
            contextType: "RIDE_REQUEST_RESPONSE",
            contextId: rideRequestId,
            recipientUserId: driverUserId,
            actorUserId: requesterUserId,
            transitionId: `request:${rideRequestId}:${status}`,
            occurredAt: updated.updatedAt.toISOString(),
          })),
        );
      }

      return serializeOwnerRideRequest(updated);
    });
  }
}
