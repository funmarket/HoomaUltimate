import { claimRideCreation, rideCreationData } from "./ride-creation-rows.js";
import {
  ownerDestinationLocation,
  privateLocationFromRow,
  rideDestinationData,
  storedDestination,
  storedPickup,
} from "./ride-endpoint-rows.js";
import { enqueueRideNotices } from "./ride-lifecycle-outbox.js";
import { Prisma, createRideEligibility, type PrismaClient } from "@hooma/database";
import { cashCurrencySchema } from "@hooma/contracts/money";
import type {
  PublicRideRequest,
  PublicRideRequestList,
  RideDestinationSummary,
  RideMineListQuery,
  RideCommunityBoardFeed,
  RideCommunityKind,
  RideRequestCommunityFeed,
  RideRequestCommunityFeedItem,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestForOwnerList,
  RideRequestStatus,
  RideEndpointPolicy,
  RideMatchDayLeg,
} from "@hooma/contracts/rides";
import type {
  RideCommunityRequestListInput,
  RideRequestCreateRecord,
  RideRequestJourneyState,
  RideRequestListInput,
  RideRequestRepository,
  RideRequestUpdateRecord,
} from "../application/ride-request.repository.js";
import {
  activeMembershipCommunities,
  communityRequestAudienceWhere,
  requireSelectedCommunities,
} from "./ride-community-audience.js";
import {
  rideRequestDestinationMapLocation,
  rideRequestDestinationMapSelect,
} from "./ride-destination-map-location.js";
import { assertRideRequestStatusTransition } from "../domain/ride-policy.js";
import { RideError } from "../domain/ride-error.js";

export const publicRideRequestSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  id: true,
  context: true,
  status: true,
  eventId: true,
  destinationPlaceId: true,
  customDestinationLabel: true,
  pickupAreaLabel: true,
  desiredDepartureAt: true,
  passengerCount: true,
  compensationType: true,
  compensationAmountMinor: true,
  compensationCurrency: true,
  compensationBasis: true,
  note: true,
  matchDayLeg: true,
  endpointPolicy: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  audienceScope: true,
  destinationEvent: { select: { id: true, title: true, startsAt: true } },
  destinationPlace: { select: { id: true, name: true, city: true, houma: true } },
});

const ownerRideRequestSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  ...publicRideRequestSelect,
  customDestinationLatitude: true,
  customDestinationLongitude: true,
  pickupPlaceId: true,
  pickupEventId: true,
  pickupLocationLabel: true,
  pickupLatitude: true,
  pickupLongitude: true,
  requesterUserId: true,
  athletesAudiences: {
    orderBy: { athletesCommunityId: "asc" },
    select: { athletesCommunity: { select: { id: true, name: true, slug: true, status: true } } },
  },
  communityAudiences: {
    orderBy: [{ createdAt: "asc" }, { communityId: "asc" }],
    select: { community: { select: { id: true, name: true, slug: true, status: true } } },
  },
});

// Single Request reads also project the authorized public destination point; list reads do not.
const publicRideRequestDetailSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  ...publicRideRequestSelect,
  ...rideRequestDestinationMapSelect,
});

const ownerRideRequestDetailSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  ...ownerRideRequestSelect,
  ...rideRequestDestinationMapSelect,
});

type PublicRideRequestRow = Prisma.RideRequestGetPayload<{
  select: typeof publicRideRequestSelect;
}>;

type OwnerRideRequestRow = Prisma.RideRequestGetPayload<{
  select: typeof ownerRideRequestSelect;
}>;

type ResolvedRideRequestAudience = {
  readonly scope: "GLOBAL" | "COMMUNITY";
  readonly communityIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
};

/** The agreed drop-off for a new seat, validated against the version the passenger saw. Runs inside the Offer lock. */
export async function lockRideRequest(
  tx: Prisma.TransactionClient,
  rideRequestId: string,
): Promise<{
  readonly id: string;
  readonly requesterUserId: string;
  readonly status: RideRequestStatus;
  readonly expiresAt: Date;
  readonly audienceScope: "GLOBAL" | "COMMUNITY";
  readonly matchDayLeg: RideMatchDayLeg | null;
  readonly endpointPolicy: RideEndpointPolicy | null;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      requesterUserId: string;
      status: RideRequestStatus;
      expiresAt: Date;
      audienceScope: "GLOBAL" | "COMMUNITY";
      matchDayLeg: RideMatchDayLeg | null;
      endpointPolicy: RideEndpointPolicy | null;
    }>
  >(
    Prisma.sql`SELECT id, "requesterUserId" AS "requesterUserId", status, "expiresAt" AS "expiresAt", "audienceScope" AS "audienceScope", "matchDayLeg" AS "matchDayLeg", "endpointPolicy" AS "endpointPolicy" FROM "RideRequest" WHERE id = ${rideRequestId} FOR UPDATE`,
  );
  return rows[0] ?? null;
}

function requestCompensationData(input: NonNullable<RideRequestCreateInput["compensationTerms"]>): {
  readonly compensationType: "FREE" | "CASH";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
  readonly compensationBasis: null;
} {
  if (input.type === "FREE") {
    return {
      compensationType: "FREE",
      compensationAmountMinor: null,
      compensationCurrency: null,
      compensationBasis: null,
    };
  }
  return {
    compensationType: "CASH",
    compensationAmountMinor: input.amountMinor,
    compensationCurrency: input.currency,
    compensationBasis: null,
  };
}

async function resolveAudienceForWrite(
  tx: Prisma.TransactionClient,
  requesterUserId: string,
  command: RideRequestCreateInput["audience"],
): Promise<ResolvedRideRequestAudience> {
  const audience = command ?? { scope: "GLOBAL" as const };
  if (audience.scope === "GLOBAL")
    return { scope: "GLOBAL", communityIds: [], athletesCommunityIds: [] };

  if (audience.selection === "SELECTED") {
    return {
      scope: "COMMUNITY",
      ...(await requireSelectedCommunities(tx, requesterUserId, audience)),
    };
  }
  const memberships = await activeMembershipCommunities(tx, requesterUserId);
  if (audience.selection === "ALL_CURRENT") {
    if (memberships.length === 0) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY",
        "Join or create a HOOMA to share this Ride request with a community",
      );
    }
    return {
      scope: "COMMUNITY",
      communityIds: memberships.map((membership) => membership.id),
      athletesCommunityIds: [],
    };
  }

  const selected = memberships.find((membership) => membership.id === audience.communityId);
  if (!selected) {
    throw new RideError(
      "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
      "Community target is not available for this Ride request",
    );
  }
  return { scope: "COMMUNITY", communityIds: [selected.id], athletesCommunityIds: [] };
}

function rideRequestDestinationSummary(
  row: Pick<
    PublicRideRequestRow,
    | "eventId"
    | "destinationEvent"
    | "destinationPlaceId"
    | "destinationPlace"
    | "customDestinationLabel"
  >,
): RideDestinationSummary {
  if (row.eventId) {
    if (!row.destinationEvent) throw new Error("RIDE_DESTINATION_EVENT_MISSING");

    return {
      type: "EVENT",
      eventId: row.destinationEvent.id,
      title: row.destinationEvent.title,
      startsAt: row.destinationEvent.startsAt.toISOString(),
    };
  }

  if (row.destinationPlaceId) {
    if (!row.destinationPlace) throw new Error("RIDE_DESTINATION_PLACE_MISSING");

    return {
      type: "PLACE",
      placeId: row.destinationPlace.id,
      name: row.destinationPlace.name,
      city: row.destinationPlace.city,
      houma: row.destinationPlace.houma,
    };
  }

  if (!row.customDestinationLabel) throw new Error("RIDE_DESTINATION_CUSTOM_MISSING");
  return { type: "CUSTOM", label: row.customDestinationLabel };
}

function serializeCommunityRideRequest(row: PublicRideRequestRow): RideRequestCommunityFeedItem {
  return {
    ...serializePublicRideRequest(row),
    href: `/rides?context=${encodeURIComponent(row.context)}`,
  };
}

function serializeOwnerRideRequest(row: OwnerRideRequestRow): RideRequestForOwner {
  return {
    ...serializePublicRideRequest(row),
    customDestinationLocation: ownerDestinationLocation(row),
    pickupLocation: privateLocationFromRow(
      row.pickupLocationLabel,
      row.pickupLatitude,
      row.pickupLongitude,
    ),
    matchDayLeg: row.matchDayLeg ?? null,
    endpointPolicy: row.endpointPolicy ?? null,
    pickupPlaceId: row.pickupPlaceId,
    pickupEventId: row.pickupEventId,
    requesterUserId: row.requesterUserId,
    audience:
      row.audienceScope === "GLOBAL"
        ? { scope: "GLOBAL" }
        : {
            scope: "COMMUNITY",
            communities: [
              ...row.communityAudiences
                .filter((audience) => audience.community.status === "ACTIVE")
                .map((audience) => ({
                  id: audience.community.id,
                  name: audience.community.name,
                  slug: audience.community.slug,
                })),
              ...row.athletesAudiences
                .filter(({ athletesCommunity }) => athletesCommunity.status === "ACTIVE")
                .map(({ athletesCommunity: { id, name, slug } }) => ({
                  id,
                  name,
                  slug,
                  kind: "ATHLETES" as const,
                })),
            ],
          },
  };
}

export function serializePublicRideRequest(row: PublicRideRequestRow): PublicRideRequest {
  return {
    id: row.id,
    context: row.context,
    status: row.status,
    destination: rideRequestDestinationSummary(row),
    pickupAreaLabel: row.pickupAreaLabel,
    desiredDepartureAt: row.desiredDepartureAt.toISOString(),
    passengerCount: row.passengerCount,
    compensationTerms: serializeRequestCompensation(row),
    note: row.note,
    matchDayLeg: row.matchDayLeg ?? null,
    endpointPolicy: row.endpointPolicy ?? null,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeRequestCompensation(row: {
  readonly compensationType: "FREE" | "CASH";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
}): PublicRideRequest["compensationTerms"] {
  if (row.compensationType === "FREE") return { type: "FREE" };
  if (row.compensationAmountMinor === null || row.compensationCurrency === null) {
    throw new Error("RIDE_REQUEST_COMPENSATION_MISSING");
  }
  return {
    type: "CASH",
    amountMinor: row.compensationAmountMinor,
    currency: cashCurrencySchema.parse(row.compensationCurrency),
  };
}

export class PrismaRideRequestRepository implements RideRequestRepository {
  constructor(private readonly db: PrismaClient) {}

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
              OR: [{ matchDayLeg: { not: null } }, { endpointPolicy: { not: null } }],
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

      const audience = input.audience
        ? await resolveAudienceForWrite(tx, requesterUserId, input.audience)
        : null;
      if (audience) {
        await tx.rideRequestAthletesAudience.deleteMany({ where: { rideRequestId } });
        await tx.rideRequestCommunityAudience.deleteMany({ where: { rideRequestId } });
      }

      if (input.pickupLocation !== undefined) {
        // A changed saved pickup invalidates any earlier consent: the owner must share the new one.
        await tx.rideRequestDriverResponse.updateMany({
          where: { rideRequestId, meetingPointSharedAt: { not: null } },
          data: { meetingPointSharedAt: null },
        });
      }

      const updated = await tx.rideRequest.update({
        where: { id: rideRequestId },
        data: {
          ...(input.destination ? rideDestinationData(input.destination) : {}),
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
          (await tx.rideRequestDriverResponse.count({
            where: { rideRequestId, status: "ACCEPTED" },
          })) > 0;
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
      await tx.rideRequestDriverResponse.updateMany({
        where: { rideRequestId, meetingPointSharedAt: { not: null } },
        data: { meetingPointSharedAt: null },
      });

      if (current.status !== status && (status === "COMPLETED" || status === "CANCELLED")) {
        const drivers = await tx.rideRequestDriverResponse.findMany({
          where: {
            rideRequestId,
            status: { in: status === "CANCELLED" ? ["OFFERED", "ACCEPTED"] : ["ACCEPTED"] },
          },
          select: { driverUserId: true },
        });
        await enqueueRideNotices(
          tx,
          drivers.map(({ driverUserId }) => ({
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
