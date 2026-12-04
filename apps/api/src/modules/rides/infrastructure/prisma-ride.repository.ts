import { Prisma, type PrismaClient } from "@hooma/database";
import { legacyRideIdentitySchema } from "@hooma/contracts/ride-products";
import {
  readRideProductState,
  rideCompensationData,
  rideDestinationData,
  rideProductStateSelect,
  rideV2MutableProductData,
} from "./prisma-ride-product-state.js";
import {
  applyRideV2TripPatch,
  validateRideV2Trip,
  type RideV2EligibilityFacts,
} from "../domain/ride-product-policy.js";
import { cashCurrencySchema } from "@hooma/contracts/money";
import type {
  PublicRideOffer,
  PublicRideOfferList,
  PublicRideRequest,
  PublicRideRequestList,
  RideDestinationSummary,
  RideMineListQuery,
  RideMineOffer,
  RideMineOfferList,
  RideMeetingPoint,
  RideMeetingPointInput,
  RideOfferCreateInput,
  RideOfferStatus,
  RideOfferUpdateInput,
  RideParticipation,
  RideParticipationForPassenger,
  RideParticipationForPassengerList,
  RideParticipationRequestInput,
  RideParticipationStatus,
  RideRequestCommunityFeed,
  RideRequestCommunityFeedItem,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestForOwnerList,
  RideRequestStatus,
  RideRequestUpdateInput,
  RideWaypoint,
} from "@hooma/contracts/rides";
import type {
  RideMeetingPointRepository,
  RideOfferListInput,
  RideOfferForOwnerRecord,
  RideOfferRepository,
  RideParticipationRepository,
} from "../application/ride-offer.repository.js";
import type {
  RideCommunityRequestListInput,
  RideRequestListInput,
  RideRequestRepository,
} from "../application/ride-request.repository.js";
import {
  activeMembershipCommunities,
  isActiveCommunityMember,
} from "./prisma-ride-reference.readers.js";
import {
  assertDriverCanReceivePassenger,
  assertRideOfferStatusTransition,
  assertRideParticipationStatusTransition,
  assertRideRequestStatusTransition,
  canViewRideMeetingPoint,
} from "../domain/ride-policy.js";
import { RideError } from "../domain/ride-error.js";

const publicRideOfferSelect = Prisma.validator<Prisma.RideOfferSelect>()({
  id: true,
  context: true,
  status: true,
  eventId: true,
  destinationPlaceId: true,
  customDestinationLabel: true,
  originAreaLabel: true,
  departureAt: true,
  totalSeats: true,
  compensationType: true,
  compensationAmountMinor: true,
  compensationCurrency: true,
  compensationBasis: true,
  vehicleMake: true,
  vehicleModel: true,
  vehicleColor: true,
  note: true,
  createdAt: true,
  updatedAt: true,
  destinationEvent: { select: { id: true, title: true, startsAt: true } },
  destinationPlace: { select: { id: true, name: true, city: true, houma: true } },
  waypoints: {
    orderBy: [{ sequence: "asc" }, { id: "asc" }],
    select: { id: true, sequence: true, placeId: true, areaLabel: true },
  },
  vehiclePhoto: { select: { id: true } },
  participations: {
    where: { status: "ACCEPTED" },
    select: { seatCount: true },
  },
});

const mineRideOfferSelect = Prisma.validator<Prisma.RideOfferSelect>()({
  id: true,
  context: true,
  status: true,
  eventId: true,
  destinationPlaceId: true,
  customDestinationLabel: true,
  originAreaLabel: true,
  departureAt: true,
  totalSeats: true,
  compensationType: true,
  compensationAmountMinor: true,
  compensationCurrency: true,
  compensationBasis: true,
  vehicleMake: true,
  vehicleModel: true,
  vehicleColor: true,
  note: true,
  createdAt: true,
  updatedAt: true,
  destinationEvent: { select: { id: true, title: true, startsAt: true } },
  destinationPlace: { select: { id: true, name: true, city: true, houma: true } },
  waypoints: {
    orderBy: [{ sequence: "asc" }, { id: "asc" }],
    select: { id: true, sequence: true, placeId: true, areaLabel: true },
  },
  vehiclePhoto: { select: { id: true } },
  _count: { select: { participations: true } },
});

const ownerRideOfferSelect = Prisma.validator<Prisma.RideOfferSelect>()({
  ...publicRideOfferSelect,
  customDestinationLatitude: true,
  customDestinationLongitude: true,
  originLocationLabel: true,
  originLatitude: true,
  originLongitude: true,
  driverUserId: true,
  participations: {
    orderBy: [{ requestedAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      rideOfferId: true,
      passengerUserId: true,
      seatCount: true,
      status: true,
      requestedAt: true,
      respondedAt: true,
      cancelledAt: true,
      completedAt: true,
    },
  },
});

const publicRideRequestSelect = Prisma.validator<Prisma.RideRequestSelect>()({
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
  pickupLocationLabel: true,
  pickupLatitude: true,
  pickupLongitude: true,
  requesterUserId: true,
  communityAudiences: {
    orderBy: [{ createdAt: "asc" }, { communityId: "asc" }],
    select: { community: { select: { id: true, name: true, slug: true, status: true } } },
  },
});

const rideParticipationSelect = Prisma.validator<Prisma.RideParticipationSelect>()({
  id: true,
  rideOfferId: true,
  passengerUserId: true,
  seatCount: true,
  status: true,
  requestedAt: true,
  respondedAt: true,
  cancelledAt: true,
  completedAt: true,
});

const rideParticipationWithOfferSelect = Prisma.validator<Prisma.RideParticipationSelect>()({
  ...rideParticipationSelect,
  rideOffer: { select: publicRideOfferSelect },
});

const rideMeetingPointSelect = Prisma.validator<Prisma.RideMeetingPointSelect>()({
  id: true,
  participationId: true,
  label: true,
  latitude: true,
  longitude: true,
  createdAt: true,
  updatedAt: true,
});

type PublicRideOfferRow = Prisma.RideOfferGetPayload<{
  select: typeof publicRideOfferSelect;
}>;
type MineRideOfferRow = Prisma.RideOfferGetPayload<{
  select: typeof mineRideOfferSelect;
}>;
type OwnerRideOfferRow = Prisma.RideOfferGetPayload<{
  select: typeof ownerRideOfferSelect;
}>;
type PublicRideRequestRow = Prisma.RideRequestGetPayload<{
  select: typeof publicRideRequestSelect;
}>;
type OwnerRideRequestRow = Prisma.RideRequestGetPayload<{
  select: typeof ownerRideRequestSelect;
}>;
type RideParticipationRow = Prisma.RideParticipationGetPayload<{
  select: typeof rideParticipationSelect;
}>;
type RideParticipationForPassengerRow = Prisma.RideParticipationGetPayload<{
  select: typeof rideParticipationWithOfferSelect;
}>;
type RideMeetingPointRow = Prisma.RideMeetingPointGetPayload<{
  select: typeof rideMeetingPointSelect;
}>;

export class PrismaRideOfferRepository
  implements RideOfferRepository, RideParticipationRepository, RideMeetingPointRepository
{
  constructor(private readonly db: PrismaClient) {}

  async listPublic(input: RideOfferListInput): Promise<PublicRideOfferList> {
    const now = new Date();
    const rows = await this.db.rideOffer.findMany({
      where: {
        productId: null,
        status: { in: ["OPEN", "FULL"] },
        departureAt: { gt: input.from && input.from > now ? input.from : now },
        ...(input.context ? { context: input.context } : {}),
        ...(input.eventId ? { eventId: input.eventId } : {}),
        ...(input.destinationPlaceId ? { destinationPlaceId: input.destinationPlaceId } : {}),
      },
      orderBy: [{ departureAt: "asc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: publicRideOfferSelect,
    });

    return {
      items: rows.slice(0, input.limit).map(serializePublicRideOffer),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  async listForDriver(driverUserId: string, input: RideMineListQuery): Promise<RideMineOfferList> {
    const rows = await this.db.rideOffer.findMany({
      where: { productId: null, driverUserId },
      orderBy: [{ departureAt: "desc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.offerCursor ? { cursor: { id: input.offerCursor }, skip: 1 } : {}),
      select: mineRideOfferSelect,
    });
    const pageRows = rows.slice(0, input.limit);
    const acceptedSeatCounts = await this.db.rideParticipation.groupBy({
      by: ["rideOfferId"],
      where: { rideOfferId: { in: pageRows.map((row) => row.id) }, status: "ACCEPTED" },
      _sum: { seatCount: true },
    });
    const acceptedSeatsByOfferId = new Map(
      acceptedSeatCounts.map((entry) => [entry.rideOfferId, entry._sum.seatCount ?? 0]),
    );

    return {
      items: pageRows.map((row) =>
        serializeMineRideOffer(row, acceptedSeatsByOfferId.get(row.id) ?? 0),
      ),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  async getPublic(rideOfferId: string): Promise<PublicRideOffer | null> {
    const now = new Date();
    const row = await this.db.rideOffer.findFirst({
      where: {
        productId: null,
        id: rideOfferId,
        status: { in: ["OPEN", "FULL"] },
        departureAt: { gt: now },
      },
      select: publicRideOfferSelect,
    });

    return row ? serializePublicRideOffer(row) : null;
  }

  async getAuthorizedHistory(
    rideOfferId: string,
    viewerUserId: string,
  ): Promise<PublicRideOffer | null> {
    const row = await this.db.rideOffer.findFirst({
      where: {
        productId: null,
        id: rideOfferId,
        OR: [
          { driverUserId: viewerUserId },
          { participations: { some: { passengerUserId: viewerUserId } } },
        ],
      },
      select: publicRideOfferSelect,
    });
    return row ? serializePublicRideOffer(row) : null;
  }

  async getForOwner(
    rideOfferId: string,
    driverUserId: string,
  ): Promise<RideOfferForOwnerRecord | null> {
    const row = await this.db.rideOffer.findFirst({
      where: { productId: null, id: rideOfferId, driverUserId },
      select: ownerRideOfferSelect,
    });

    return row ? serializeOwnerRideOffer(row) : null;
  }

  async getPrivateOriginForViewer(rideOfferId: string, viewerUserId: string) {
    const row = await this.db.rideOffer.findFirst({
      where: {
        productId: null,
        id: rideOfferId,
        OR: [
          { driverUserId: viewerUserId },
          { participations: { some: { passengerUserId: viewerUserId, status: "ACCEPTED" } } },
        ],
      },
      select: {
        driverUserId: true,
        status: true,
        departureAt: true,
        originLocationLabel: true,
        originLatitude: true,
        originLongitude: true,
        participations: {
          where: { passengerUserId: viewerUserId, status: "ACCEPTED" },
          select: { id: true },
        },
      },
    });
    if (!row) return null;
    const isOwner = row.driverUserId === viewerUserId;
    const canReadAsPassenger =
      row.participations.length > 0 &&
      ((["OPEN", "FULL"].includes(row.status) && row.departureAt > new Date()) ||
        row.status === "DEPARTED");
    if (!isOwner && !canReadAsPassenger) return null;
    return privateLocationFromRow(row.originLocationLabel, row.originLatitude, row.originLongitude);
  }

  async create(
    driverUserId: string,
    input: RideOfferCreateInput,
  ): Promise<RideOfferForOwnerRecord> {
    const created = await this.db.rideOffer.create({
      data: {
        driverUserId,
        context: input.context ?? "MATCHDAY",
        ...rideDestinationData(input.destination),
        ...offerCreateFields(input),
        ...rideCompensationData(input.compensationTerms ?? { type: "FREE" }),
      },
      select: ownerRideOfferSelect,
    });

    return serializeOwnerRideOffer(created);
  }

  /** Internal persistence only; no R05 HTTP caller supplies product state or facts. */
  async createV2(
    driverUserId: string,
    input: Omit<RideOfferCreateInput, "context" | "destination" | "compensationTerms">,
    productState: unknown,
    facts: RideV2EligibilityFacts,
  ) {
    const trip = validateRideV2Trip(productState, facts);
    if (trip.actor !== "OFFER") {
      throw new RideError(
        "RIDE_PRODUCT_ACTOR_INCOMPATIBLE",
        "Product actor differs from repository",
      );
    }
    return this.db.$transaction(async (tx) => {
      const row = await tx.rideOffer.create({
        data: {
          driverUserId,
          ...offerCreateFields(input),
          context: null,
          productId: trip.productId,
          ...rideV2MutableProductData(trip),
        },
        select: rideProductStateSelect,
      });
      return readRideProductState(row, "OFFER");
    });
  }

  async getProductStateForOwner(rideId: string, driverUserId: string) {
    const row = await this.db.rideOffer.findFirst({
      where: { id: rideId, driverUserId },
      select: rideProductStateSelect,
    });
    return row ? readRideProductState(row, "OFFER") : null;
  }

  async updateV2Product(
    rideId: string,
    driverUserId: string,
    patch: unknown,
    facts: RideV2EligibilityFacts,
  ) {
    return this.db.$transaction(async (tx) => {
      const locked = await lockRideOffer(tx, rideId, "v2");
      if (
        !locked ||
        locked.driverUserId !== driverUserId ||
        locked.departureAt <= new Date() ||
        !["OPEN", "FULL"].includes(locked.status)
      )
        return null;
      const row = await tx.rideOffer.findUniqueOrThrow({
        where: { id: rideId },
        select: rideProductStateSelect,
      });
      const current = readRideProductState(row, "OFFER");
      if (current.kind !== "V2") return null;
      const next = applyRideV2TripPatch(current.trip, patch, facts);
      const updated = await tx.rideOffer.update({
        where: { id: rideId },
        data: rideV2MutableProductData(next),
        select: rideProductStateSelect,
      });
      return readRideProductState(updated, "OFFER");
    });
  }

  async update(
    rideOfferId: string,
    driverUserId: string,
    input: RideOfferUpdateInput,
  ): Promise<RideOfferForOwnerRecord | null> {
    return this.db.$transaction(async (tx) => {
      const existing = await lockRideOffer(tx, rideOfferId);
      if (
        !existing ||
        existing.driverUserId !== driverUserId ||
        !["OPEN", "FULL"].includes(existing.status)
      ) {
        return null;
      }
      const now = new Date();
      if (
        existing.departureAt <= now ||
        (input.departureAt !== undefined && new Date(input.departureAt) <= now)
      )
        return null;

      if (input.totalSeats !== undefined) {
        const acceptedSeats = await acceptedSeatCount(tx, rideOfferId);
        if (input.totalSeats < acceptedSeats) return null;
      }

      if (input.waypoints !== undefined) {
        await tx.rideOfferWaypoint.deleteMany({ where: { rideOfferId } });
      }

      await tx.rideOffer.update({
        where: { id: rideOfferId },
        data: {
          ...(input.destination ? rideDestinationData(input.destination) : {}),
          ...(input.originLocation !== undefined
            ? {
                originLocationLabel: input.originLocation?.label ?? null,
                originLatitude: input.originLocation?.latitude ?? null,
                originLongitude: input.originLocation?.longitude ?? null,
              }
            : {}),
          ...(input.originAreaLabel !== undefined
            ? { originAreaLabel: input.originAreaLabel }
            : {}),
          ...(input.departureAt !== undefined ? { departureAt: new Date(input.departureAt) } : {}),
          ...(input.totalSeats !== undefined ? { totalSeats: input.totalSeats } : {}),
          ...(input.context !== undefined ? { context: input.context } : {}),
          ...(input.compensationTerms !== undefined
            ? rideCompensationData(input.compensationTerms)
            : {}),
          ...(input.vehicleMake !== undefined ? { vehicleMake: input.vehicleMake } : {}),
          ...(input.vehicleModel !== undefined ? { vehicleModel: input.vehicleModel } : {}),
          ...(input.vehicleColor !== undefined ? { vehicleColor: input.vehicleColor } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
          ...(input.waypoints !== undefined
            ? { waypoints: { create: waypointCreateData(input.waypoints) } }
            : {}),
        },
        select: ownerRideOfferSelect,
      });

      if (input.totalSeats !== undefined) {
        await refreshRideOfferCapacityStatus(tx, rideOfferId);
      }

      const final = await tx.rideOffer.findUniqueOrThrow({
        where: { id: rideOfferId },
        select: ownerRideOfferSelect,
      });
      return serializeOwnerRideOffer(final);
    });
  }

  async updateStatus(
    rideOfferId: string,
    driverUserId: string,
    status: RideOfferStatus,
  ): Promise<RideOfferForOwnerRecord | null> {
    return this.db.$transaction(async (tx) => {
      const current = await lockRideOffer(tx, rideOfferId);
      if (!current || current.driverUserId !== driverUserId) return null;
      if (status === "DEPARTED" && current.departureAt <= new Date()) return null;

      assertRideOfferStatusTransition(current.status, status);

      await tx.rideOffer.update({
        where: { id: rideOfferId },
        data: { status },
        select: ownerRideOfferSelect,
      });

      const now = new Date();
      if (status === "CANCELLED" || status === "EXPIRED") {
        await tx.rideParticipation.updateMany({
          where: { rideOfferId, status: { in: ["REQUESTED", "ACCEPTED"] } },
          data: participationStatusData("CANCELLED", now),
        });
      } else if (status === "DEPARTED") {
        await tx.rideParticipation.updateMany({
          where: { rideOfferId, status: "REQUESTED" },
          data: participationStatusData("CANCELLED", now),
        });
      } else if (status === "COMPLETED") {
        await tx.rideParticipation.updateMany({
          where: { rideOfferId, status: "REQUESTED" },
          data: participationStatusData("CANCELLED", now),
        });
        await tx.rideParticipation.updateMany({
          where: { rideOfferId, status: "ACCEPTED" },
          data: participationStatusData("COMPLETED", now),
        });
      }

      const final = await tx.rideOffer.findUniqueOrThrow({
        where: { id: rideOfferId },
        select: ownerRideOfferSelect,
      });
      return serializeOwnerRideOffer(final);
    });
  }

  async requestParticipation(
    rideOfferId: string,
    passengerUserId: string,
    input: RideParticipationRequestInput,
  ): Promise<RideParticipation | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, rideOfferId);
      if (!offer || offer.status !== "OPEN" || offer.departureAt <= new Date()) return null;

      assertDriverCanReceivePassenger(offer.driverUserId, passengerUserId);

      const existing = await tx.rideParticipation.findUnique({
        where: { rideOfferId_passengerUserId: { rideOfferId, passengerUserId } },
        select: rideParticipationSelect,
      });
      if (existing) return serializeRideParticipation(existing);

      const participation = await tx.rideParticipation.create({
        data: {
          rideOfferId,
          passengerUserId,
          seatCount: input.seatCount,
        },
        select: rideParticipationSelect,
      });

      return serializeRideParticipation(participation);
    });
  }

  async listForPassenger(
    passengerUserId: string,
    input: RideMineListQuery,
  ): Promise<RideParticipationForPassengerList> {
    const rows = await this.db.rideParticipation.findMany({
      where: { passengerUserId, rideOffer: { productId: null } },
      orderBy: [{ requestedAt: "desc" }, { id: "asc" }],
      take: input.limit + 1,
      ...(input.participationCursor ? { cursor: { id: input.participationCursor }, skip: 1 } : {}),
      select: rideParticipationWithOfferSelect,
    });

    return {
      items: rows.slice(0, input.limit).map(serializeRideParticipationForPassenger),
      nextCursor: rows.length > input.limit ? (rows[input.limit - 1]?.id ?? null) : null,
    };
  }

  async getForPassenger(
    rideOfferId: string,
    passengerUserId: string,
  ): Promise<RideParticipation | null> {
    const row = await this.db.rideParticipation.findFirst({
      where: { rideOfferId, passengerUserId, rideOffer: { productId: null } },
      select: rideParticipationSelect,
    });

    return row ? serializeRideParticipation(row) : null;
  }

  async updateParticipationStatus(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly status: RideParticipationStatus;
  }): Promise<RideParticipation | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, input.rideOfferId);
      if (
        !offer ||
        (input.status === "ACCEPTED" &&
          (offer.status !== "OPEN" || offer.departureAt <= new Date()))
      )
        return null;

      const participation = await tx.rideParticipation.findFirst({
        where: { id: input.participationId, rideOfferId: input.rideOfferId },
        select: rideParticipationSelect,
      });
      if (!participation) return null;

      const actorIsDriver = offer.driverUserId === input.actorUserId;
      const actorIsPassenger = participation.passengerUserId === input.actorUserId;
      if (!canActorUpdateParticipation(input.status, actorIsDriver, actorIsPassenger)) return null;

      assertRideParticipationStatusTransition(participation.status, input.status);

      if (input.status === "ACCEPTED") {
        const acceptedSeats = await acceptedSeatCount(tx, input.rideOfferId, participation.id);
        if (acceptedSeats + participation.seatCount > offer.totalSeats) return null;
      }

      const now = new Date();
      const updated = await tx.rideParticipation.update({
        where: { id: participation.id },
        data: participationStatusData(input.status, now),
        select: rideParticipationSelect,
      });

      if (input.status === "ACCEPTED" || input.status === "CANCELLED") {
        await refreshRideOfferCapacityStatus(tx, input.rideOfferId);
      }

      return serializeRideParticipation(updated);
    });
  }

  async upsertForParticipation(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly driverUserId: string;
    readonly meetingPoint: RideMeetingPointInput;
  }): Promise<RideMeetingPoint | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, input.rideOfferId);
      if (
        !offer ||
        offer.driverUserId !== input.driverUserId ||
        !["OPEN", "FULL"].includes(offer.status) ||
        offer.departureAt <= new Date()
      )
        return null;
      const participation = await tx.rideParticipation.findFirst({
        where: {
          id: input.participationId,
          rideOfferId: input.rideOfferId,
          status: "ACCEPTED",
          rideOffer: {
            driverUserId: input.driverUserId,
            status: { in: ["OPEN", "FULL"] },
            departureAt: { gt: new Date() },
          },
        },
        select: { id: true },
      });
      if (!participation) return null;

      const meetingPoint = await tx.rideMeetingPoint.upsert({
        where: { participationId: input.participationId },
        create: {
          participationId: input.participationId,
          label: input.meetingPoint.label,
          latitude: input.meetingPoint.latitude ?? null,
          longitude: input.meetingPoint.longitude ?? null,
        },
        update: {
          label: input.meetingPoint.label,
          latitude: input.meetingPoint.latitude ?? null,
          longitude: input.meetingPoint.longitude ?? null,
        },
        select: rideMeetingPointSelect,
      });

      return serializeRideMeetingPoint(meetingPoint);
    });
  }

  async getForAuthorizedViewer(input: {
    readonly participationId: string;
    readonly viewerUserId: string;
  }): Promise<RideMeetingPoint | null> {
    const row = await this.db.rideMeetingPoint.findUnique({
      where: { participationId: input.participationId },
      select: {
        ...rideMeetingPointSelect,
        participation: {
          select: {
            status: true,
            passengerUserId: true,
            rideOffer: {
              select: { driverUserId: true, status: true, departureAt: true, productId: true },
            },
          },
        },
      },
    });
    if (
      !row ||
      row.participation.rideOffer.productId !== null ||
      row.participation.status !== "ACCEPTED" ||
      !["OPEN", "FULL", "DEPARTED"].includes(row.participation.rideOffer.status) ||
      (["OPEN", "FULL"].includes(row.participation.rideOffer.status) &&
        row.participation.rideOffer.departureAt <= new Date())
    ) {
      return null;
    }

    const allowed = canViewRideMeetingPoint({
      viewerUserId: input.viewerUserId,
      driverUserId: row.participation.rideOffer.driverUserId,
      acceptedPassengerUserId: row.participation.passengerUserId,
    });

    return allowed ? serializeRideMeetingPoint(row) : null;
  }
}

export class PrismaRideRequestRepository implements RideRequestRepository {
  constructor(private readonly db: PrismaClient) {}

  async listPublic(input: RideRequestListInput): Promise<PublicRideRequestList> {
    const rows = await this.db.rideRequest.findMany({
      where: {
        productId: null,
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
    const viewerCanRead = await isActiveCommunityMember(
      this.db,
      input.viewerUserId,
      input.communityId,
    );
    if (!viewerCanRead) return { items: [], nextCursor: null };

    const rows = await this.db.rideRequest.findMany({
      where: {
        productId: null,
        audienceScope: "COMMUNITY",
        status: "OPEN",
        expiresAt: { gt: new Date() },
        communityAudiences: { some: { communityId: input.communityId } },
        requester: {
          communityMemberships: {
            some: { communityId: input.communityId, leftAt: null, community: { status: "ACTIVE" } },
          },
        },
      },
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

  async listForRequester(
    requesterUserId: string,
    input: RideMineListQuery,
  ): Promise<RideRequestForOwnerList> {
    const rows = await this.db.rideRequest.findMany({
      where: { productId: null, requesterUserId },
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

  async getPublic(rideRequestId: string): Promise<PublicRideRequest | null> {
    const row = await this.db.rideRequest.findFirst({
      where: {
        productId: null,
        id: rideRequestId,
        audienceScope: "GLOBAL",
        status: "OPEN",
        expiresAt: { gt: new Date() },
      },
      select: publicRideRequestSelect,
    });

    return row ? serializePublicRideRequest(row) : null;
  }

  async getForCommunity(input: {
    communityId: string;
    viewerUserId: string;
    rideRequestId: string;
  }): Promise<PublicRideRequest | null> {
    const viewerIsMember = await isActiveCommunityMember(
      this.db,
      input.viewerUserId,
      input.communityId,
    );
    if (!viewerIsMember) return null;
    const row = await this.db.rideRequest.findFirst({
      where: {
        productId: null,
        id: input.rideRequestId,
        audienceScope: "COMMUNITY",
        status: "OPEN",
        expiresAt: { gt: new Date() },
        communityAudiences: {
          some: { communityId: input.communityId, community: { status: "ACTIVE" } },
        },
        requester: {
          communityMemberships: {
            some: { communityId: input.communityId, leftAt: null, community: { status: "ACTIVE" } },
          },
        },
      },
      select: publicRideRequestSelect,
    });
    return row ? serializeCommunityRideRequest(row) : null;
  }

  async getCommunityWhistleContext(input: {
    readonly viewerUserId: string;
    readonly rideRequestId: string;
  }) {
    const row = await this.db.rideRequest.findFirst({
      where: {
        productId: null,
        id: input.rideRequestId,
        audienceScope: "COMMUNITY",
        status: "OPEN",
        expiresAt: { gt: new Date() },
        communityAudiences: {
          some: {
            community: {
              status: "ACTIVE",
              memberships: {
                some: { userId: input.viewerUserId, leftAt: null },
              },
            },
          },
        },
        requester: {
          communityMemberships: {
            some: {
              leftAt: null,
              community: {
                status: "ACTIVE",
                rideRequestAudiences: { some: { rideRequestId: input.rideRequestId } },
              },
            },
          },
        },
      },
      select: { requesterUserId: true },
    });
    return row ? { requesterUserId: row.requesterUserId } : null;
  }

  async getForRequester(
    rideRequestId: string,
    requesterUserId: string,
  ): Promise<RideRequestForOwner | null> {
    const row = await this.db.rideRequest.findFirst({
      where: { productId: null, id: rideRequestId, requesterUserId },
      select: ownerRideRequestSelect,
    });

    return row ? serializeOwnerRideRequest(row) : null;
  }

  async create(
    requesterUserId: string,
    input: RideRequestCreateInput,
  ): Promise<RideRequestForOwner> {
    return this.db.$transaction(async (tx) => {
      const audience = await resolveAudienceForWrite(tx, requesterUserId, input.audience);
      const created = await tx.rideRequest.create({
        data: {
          requesterUserId,
          context: input.context ?? "MATCHDAY",
          ...rideDestinationData(input.destination),
          ...requestCreateFields(input, audience),
          ...rideCompensationData(input.compensationTerms ?? { type: "FREE" }),
        },
        select: ownerRideRequestSelect,
      });

      return serializeOwnerRideRequest(created);
    });
  }

  /** Internal persistence only; no R05 HTTP caller supplies product state or facts. */
  async createV2(
    requesterUserId: string,
    input: Omit<RideRequestCreateInput, "context" | "destination" | "compensationTerms">,
    productState: unknown,
    facts: RideV2EligibilityFacts,
  ) {
    const trip = validateRideV2Trip(productState, facts);
    if (trip.actor !== "REQUEST") {
      throw new RideError(
        "RIDE_PRODUCT_ACTOR_INCOMPATIBLE",
        "Product actor differs from repository",
      );
    }
    return this.db.$transaction(async (tx) => {
      const audience = await resolveAudienceForWrite(tx, requesterUserId, input.audience);
      const row = await tx.rideRequest.create({
        data: {
          requesterUserId,
          ...requestCreateFields(input, audience),
          context: null,
          productId: trip.productId,
          ...rideV2MutableProductData(trip),
        },
        select: rideProductStateSelect,
      });
      return readRideProductState(row, "REQUEST");
    });
  }

  async getProductStateForOwner(rideId: string, requesterUserId: string) {
    const row = await this.db.rideRequest.findFirst({
      where: { id: rideId, requesterUserId },
      select: rideProductStateSelect,
    });
    return row ? readRideProductState(row, "REQUEST") : null;
  }

  async updateV2Product(
    rideId: string,
    requesterUserId: string,
    patch: unknown,
    facts: RideV2EligibilityFacts,
  ) {
    return this.db.$transaction(async (tx) => {
      const locked = await lockRideRequest(tx, rideId, "v2");
      if (
        !locked ||
        locked.requesterUserId !== requesterUserId ||
        locked.expiresAt <= new Date() ||
        locked.status !== "OPEN"
      )
        return null;
      const row = await tx.rideRequest.findUniqueOrThrow({
        where: { id: rideId },
        select: rideProductStateSelect,
      });
      const current = readRideProductState(row, "REQUEST");
      if (current.kind !== "V2") return null;
      const next = applyRideV2TripPatch(current.trip, patch, facts);
      const updated = await tx.rideRequest.update({
        where: { id: rideId },
        data: rideV2MutableProductData(next),
        select: rideProductStateSelect,
      });
      return readRideProductState(updated, "REQUEST");
    });
  }

  async update(
    rideRequestId: string,
    requesterUserId: string,
    input: RideRequestUpdateInput,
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
        await tx.rideRequestCommunityAudience.deleteMany({ where: { rideRequestId } });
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
              }
            : {}),
          ...(input.desiredDepartureAt !== undefined
            ? { desiredDepartureAt: new Date(input.desiredDepartureAt) }
            : {}),
          ...(input.passengerCount !== undefined ? { passengerCount: input.passengerCount } : {}),
          ...(input.context !== undefined ? { context: input.context } : {}),
          ...(input.compensationTerms !== undefined
            ? rideCompensationData(input.compensationTerms)
            : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
          ...(input.expiresAt !== undefined ? { expiresAt: new Date(input.expiresAt) } : {}),
          ...(audience
            ? {
                audienceScope: audience.scope,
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
      if (status !== "CANCELLED" && current.expiresAt <= new Date()) return null;

      assertRideRequestStatusTransition(current.status, status);

      const updated = await tx.rideRequest.update({
        where: { id: rideRequestId, status: current.status },
        data: { status },
        select: ownerRideRequestSelect,
      });

      return serializeOwnerRideRequest(updated);
    });
  }
}

function offerCreateFields(
  input: Omit<RideOfferCreateInput, "context" | "destination" | "compensationTerms">,
) {
  return {
    originAreaLabel: input.originAreaLabel,
    originLocationLabel: input.originLocation?.label ?? null,
    originLatitude: input.originLocation?.latitude ?? null,
    originLongitude: input.originLocation?.longitude ?? null,
    departureAt: new Date(input.departureAt),
    totalSeats: input.totalSeats,
    vehicleMake: input.vehicleMake ?? null,
    vehicleModel: input.vehicleModel ?? null,
    vehicleColor: input.vehicleColor ?? null,
    note: input.note ?? null,
    waypoints: { create: waypointCreateData(input.waypoints ?? []) },
  };
}

function requestCreateFields(
  input: Omit<RideRequestCreateInput, "context" | "destination" | "compensationTerms">,
  audience: ResolvedRideRequestAudience,
) {
  return {
    pickupAreaLabel: input.pickupAreaLabel,
    pickupLocationLabel: input.pickupLocation?.label ?? null,
    pickupLatitude: input.pickupLocation?.latitude ?? null,
    pickupLongitude: input.pickupLocation?.longitude ?? null,
    desiredDepartureAt: new Date(input.desiredDepartureAt),
    passengerCount: input.passengerCount,
    note: input.note ?? null,
    expiresAt: new Date(input.expiresAt),
    audienceScope: audience.scope,
    communityAudiences: {
      create: audience.communityIds.map((communityId) => ({ communityId })),
    },
  };
}

function waypointCreateData(waypoints: NonNullable<RideOfferCreateInput["waypoints"]>): Array<{
  readonly sequence: number;
  readonly placeId: string | null;
  readonly areaLabel: string;
}> {
  return waypoints.map((waypoint) => ({
    sequence: waypoint.sequence,
    placeId: waypoint.placeId ?? null,
    areaLabel: waypoint.areaLabel,
  }));
}

function serializePublicRideOffer(row: PublicRideOfferRow): PublicRideOffer {
  return {
    id: row.id,
    context: legacyRideIdentitySchema.parse({ id: row.id, context: row.context }).context,
    status: row.status,
    destination: rideDestinationSummary(row),
    originAreaLabel: row.originAreaLabel,
    departureAt: row.departureAt.toISOString(),
    totalSeats: row.totalSeats,
    availableSeats: availableSeats(row.totalSeats, row.participations),
    compensationTerms: serializeOfferCompensation(row),
    vehicleMake: row.vehicleMake,
    vehicleModel: row.vehicleModel,
    vehicleColor: row.vehicleColor,
    note: row.note,
    hasVehiclePhoto: row.vehiclePhoto !== null,
    waypoints: row.waypoints.map(serializeRideWaypoint),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeMineRideOffer(row: MineRideOfferRow, acceptedSeats: number): RideMineOffer {
  return {
    id: row.id,
    context: legacyRideIdentitySchema.parse({ id: row.id, context: row.context }).context,
    status: row.status,
    destination: rideDestinationSummary(row),
    originAreaLabel: row.originAreaLabel,
    departureAt: row.departureAt.toISOString(),
    totalSeats: row.totalSeats,
    availableSeats: Math.max(row.totalSeats - acceptedSeats, 0),
    compensationTerms: serializeOfferCompensation(row),
    vehicleMake: row.vehicleMake,
    vehicleModel: row.vehicleModel,
    vehicleColor: row.vehicleColor,
    note: row.note,
    hasVehiclePhoto: row.vehiclePhoto !== null,
    waypoints: row.waypoints.map(serializeRideWaypoint),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    participationCount: row._count.participations,
  };
}

function serializeOwnerRideOffer(row: OwnerRideOfferRow): RideOfferForOwnerRecord {
  return {
    ...serializePublicRideOffer(row),
    customDestinationLocation: ownerDestinationLocation(row),
    originLocation: privateLocationFromRow(
      row.originLocationLabel,
      row.originLatitude,
      row.originLongitude,
    ),
    driverUserId: row.driverUserId,
    participations: row.participations.map(serializeRideParticipation),
  };
}

function serializePublicRideRequest(row: PublicRideRequestRow): PublicRideRequest {
  return {
    id: row.id,
    context: legacyRideIdentitySchema.parse({ id: row.id, context: row.context }).context,
    status: row.status,
    destination: rideRequestDestinationSummary(row),
    pickupAreaLabel: row.pickupAreaLabel,
    desiredDepartureAt: row.desiredDepartureAt.toISOString(),
    passengerCount: row.passengerCount,
    compensationTerms: serializeRequestCompensation(row),
    note: row.note,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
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
    requesterUserId: row.requesterUserId,
    audience:
      row.audienceScope === "GLOBAL"
        ? { scope: "GLOBAL" }
        : {
            scope: "COMMUNITY",
            communities: row.communityAudiences
              .filter((audience) => audience.community.status === "ACTIVE")
              .map((audience) => ({
                id: audience.community.id,
                name: audience.community.name,
                slug: audience.community.slug,
              })),
          },
  };
}

function privateLocationFromRow(
  label: string | null,
  latitude: Prisma.Decimal | null,
  longitude: Prisma.Decimal | null,
) {
  if (!label || latitude === null || longitude === null) return null;
  return { label, latitude: latitude.toNumber(), longitude: longitude.toNumber() };
}

function ownerDestinationLocation(row: {
  customDestinationLatitude: Prisma.Decimal | null;
  customDestinationLongitude: Prisma.Decimal | null;
}) {
  if (row.customDestinationLatitude === null || row.customDestinationLongitude === null)
    return null;
  return {
    latitude: row.customDestinationLatitude.toNumber(),
    longitude: row.customDestinationLongitude.toNumber(),
  };
}

function serializeCommunityRideRequest(row: PublicRideRequestRow): RideRequestCommunityFeedItem {
  const request = serializePublicRideRequest(row);
  return { ...request, href: `/rides?context=${encodeURIComponent(request.context)}` };
}

function serializeRideParticipation(row: RideParticipationRow): RideParticipation {
  return {
    id: row.id,
    rideOfferId: row.rideOfferId,
    passengerUserId: row.passengerUserId,
    seatCount: row.seatCount,
    status: row.status,
    requestedAt: row.requestedAt.toISOString(),
    respondedAt: row.respondedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

function serializeRideParticipationForPassenger(
  row: RideParticipationForPassengerRow,
): RideParticipationForPassenger {
  return {
    ...serializeRideParticipation(row),
    offer: serializePublicRideOffer(row.rideOffer),
  };
}

function serializeOfferCompensation(row: {
  readonly compensationType: "FREE" | "CASH" | "SPLIT_GAS";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
  readonly compensationBasis: "PER_SEAT" | "TOTAL" | null;
}): PublicRideOffer["compensationTerms"] {
  if (row.compensationType === "FREE") return { type: "FREE" };
  if (row.compensationType !== "CASH") throw new Error("RIDE_LEGACY_COMPENSATION_INVALID");
  if (
    row.compensationAmountMinor === null ||
    row.compensationCurrency === null ||
    row.compensationBasis === null
  ) {
    throw new Error("RIDE_OFFER_COMPENSATION_MISSING");
  }
  return {
    type: "CASH",
    amountMinor: row.compensationAmountMinor,
    currency: cashCurrencySchema.parse(row.compensationCurrency),
    basis: row.compensationBasis,
  };
}

function serializeRequestCompensation(row: {
  readonly compensationType: "FREE" | "CASH" | "SPLIT_GAS";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
}): PublicRideRequest["compensationTerms"] {
  if (row.compensationType === "FREE") return { type: "FREE" };
  if (row.compensationType !== "CASH") throw new Error("RIDE_LEGACY_COMPENSATION_INVALID");
  if (row.compensationAmountMinor === null || row.compensationCurrency === null) {
    throw new Error("RIDE_REQUEST_COMPENSATION_MISSING");
  }
  return {
    type: "CASH",
    amountMinor: row.compensationAmountMinor,
    currency: cashCurrencySchema.parse(row.compensationCurrency),
  };
}

function serializeRideMeetingPoint(row: RideMeetingPointRow): RideMeetingPoint {
  return {
    id: row.id,
    participationId: row.participationId,
    label: row.label,
    latitude: row.latitude === null ? null : Number(row.latitude),
    longitude: row.longitude === null ? null : Number(row.longitude),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeRideWaypoint(row: RideWaypoint): RideWaypoint {
  return {
    id: row.id,
    sequence: row.sequence,
    placeId: row.placeId,
    areaLabel: row.areaLabel,
  };
}

function rideDestinationSummary(
  row: PublicRideOfferRow | MineRideOfferRow,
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

function rideRequestDestinationSummary(row: PublicRideRequestRow): RideDestinationSummary {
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

function availableSeats(
  totalSeats: number,
  participations: readonly { readonly seatCount: number }[],
): number {
  const acceptedSeats = participations.reduce(
    (sum, participation) => sum + participation.seatCount,
    0,
  );
  return Math.max(totalSeats - acceptedSeats, 0);
}

async function lockRideOffer(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  version: "legacy" | "v2" = "legacy",
): Promise<{
  readonly id: string;
  readonly driverUserId: string;
  readonly status: RideOfferStatus;
  readonly totalSeats: number;
  readonly departureAt: Date;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      driverUserId: string;
      status: RideOfferStatus;
      totalSeats: number;
      departureAt: Date;
    }>
  >(
    Prisma.sql`SELECT id, "driverUserId" AS "driverUserId", status, "totalSeats" AS "totalSeats", "departureAt" AS "departureAt" FROM "RideOffer" WHERE id = ${rideOfferId} AND ${version === "legacy" ? Prisma.sql`"productId" IS NULL` : Prisma.sql`"productId" IS NOT NULL`} FOR UPDATE`,
  );

  return rows[0] ?? null;
}

async function lockRideRequest(
  tx: Prisma.TransactionClient,
  rideRequestId: string,
  version: "legacy" | "v2" = "legacy",
): Promise<{
  readonly id: string;
  readonly requesterUserId: string;
  readonly status: RideRequestStatus;
  readonly expiresAt: Date;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      requesterUserId: string;
      status: RideRequestStatus;
      expiresAt: Date;
    }>
  >(
    Prisma.sql`SELECT id, "requesterUserId" AS "requesterUserId", status, "expiresAt" AS "expiresAt" FROM "RideRequest" WHERE id = ${rideRequestId} AND ${version === "legacy" ? Prisma.sql`"productId" IS NULL` : Prisma.sql`"productId" IS NOT NULL`} FOR UPDATE`,
  );
  return rows[0] ?? null;
}

async function acceptedSeatCount(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  excludingParticipationId?: string,
): Promise<number> {
  const aggregate = await tx.rideParticipation.aggregate({
    where: {
      rideOfferId,
      status: "ACCEPTED",
      ...(excludingParticipationId ? { id: { not: excludingParticipationId } } : {}),
    },
    _sum: { seatCount: true },
  });

  return aggregate._sum.seatCount ?? 0;
}

async function refreshRideOfferCapacityStatus(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
): Promise<void> {
  const offer = await tx.rideOffer.findUniqueOrThrow({
    where: { id: rideOfferId },
    select: { status: true, totalSeats: true },
  });
  if (!["OPEN", "FULL"].includes(offer.status)) return;

  const acceptedSeats = await acceptedSeatCount(tx, rideOfferId);
  const status: RideOfferStatus = acceptedSeats >= offer.totalSeats ? "FULL" : "OPEN";
  if (status !== offer.status) {
    await tx.rideOffer.update({ where: { id: rideOfferId }, data: { status } });
  }
}

function canActorUpdateParticipation(
  status: RideParticipationStatus,
  actorIsDriver: boolean,
  actorIsPassenger: boolean,
): boolean {
  if (status === "ACCEPTED" || status === "REJECTED" || status === "COMPLETED") {
    return actorIsDriver;
  }

  if (status === "CANCELLED") return actorIsDriver || actorIsPassenger;

  return false;
}

function participationStatusData(status: RideParticipationStatus, now: Date) {
  if (status === "ACCEPTED") {
    return { status, respondedAt: now, cancelledAt: null, completedAt: null };
  }

  if (status === "REJECTED") return { status, respondedAt: now };

  if (status === "CANCELLED") return { status, cancelledAt: now };

  if (status === "COMPLETED") return { status, completedAt: now };

  return { status };
}

type ResolvedRideRequestAudience = {
  readonly scope: "GLOBAL" | "COMMUNITY";
  readonly communityIds: readonly string[];
};

async function resolveAudienceForWrite(
  tx: Prisma.TransactionClient,
  requesterUserId: string,
  command: RideRequestCreateInput["audience"],
): Promise<ResolvedRideRequestAudience> {
  const audience = command ?? { scope: "GLOBAL" as const };
  if (audience.scope === "GLOBAL") return { scope: "GLOBAL", communityIds: [] };

  const memberships = await activeMembershipCommunities(tx, requesterUserId);
  if (audience.selection === "ALL_CURRENT") {
    if (memberships.length === 0) {
      throw new RideError(
        "RIDE_REQUEST_COMMUNITY_AUDIENCE_EMPTY",
        "Join or create a HOOMA to share this Ride request with a community",
      );
    }
    return { scope: "COMMUNITY", communityIds: memberships.map((membership) => membership.id) };
  }

  const selected = memberships.find((membership) => membership.id === audience.communityId);
  if (!selected) {
    throw new RideError(
      "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
      "Community target is not available for this Ride request",
    );
  }
  return { scope: "COMMUNITY", communityIds: [selected.id] };
}
