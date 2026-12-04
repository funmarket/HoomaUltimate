import {
  publicRideOfferSelect,
  mineRideOfferSelect,
  ownerRideOfferSelect,
  publicRideRequestSelect,
  ownerRideRequestSelect,
  rideParticipationSelect,
  rideParticipationWithOfferSelect,
  rideMeetingPointSelect,
  serializePublicRideOffer,
  serializePublicV2Offer,
  serializeOwnerV2Offer,
  serializeMineRideOffer,
  serializeMineV2Offer,
  serializeOwnerRideOffer,
  serializePublicRideRequest,
  serializePublicV2Request,
  serializeOwnerV2Request,
  serializeOwnerRideRequest,
  privateLocationFromRow,
  serializeCommunityRideRequest,
  serializeRideParticipation,
  serializeRideParticipationForPassenger,
  serializeRideMeetingPoint,
} from "./prisma-ride-projections.js";
import {
  type OwnerRideV2Offer,
  type OwnerRideV2Request,
  type RideV2ListQuery,
} from "@hooma/contracts/ride-products";
import type { RideV2FieldsPatch } from "@hooma/contracts/ride-products";
import type {
  RideV2OfferFields,
  RideV2ProductReadback,
  RideV2RequestFields,
} from "@hooma/contracts/ride-products";
import {
  inRideProductTransaction,
  resolveRideProductFacts,
} from "./prisma-ride-product-eligibility.js";
import { Prisma, type PrismaClient } from "@hooma/database";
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
import type {
  PublicRideOffer,
  PublicRideOfferList,
  PublicRideRequest,
  PublicRideRequestList,
  RideMineListQuery,
  RideMineOfferList,
  RideMeetingPoint,
  RideMeetingPointInput,
  RideOfferCreateInput,
  RideOfferStatus,
  RideOfferUpdateInput,
  RideParticipation,
  RideParticipationForPassengerList,
  RideParticipationRequestInput,
  RideParticipationStatus,
  RideRequestCommunityFeed,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestForOwnerList,
  RideRequestStatus,
  RideRequestUpdateInput,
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

function isUniqueViolation(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002";
}

function creationReplay(
  row: Parameters<typeof requireV2ProductReadback>[0] & { creationPayloadHash: string | null },
  payloadHash: string,
  actor: "OFFER" | "REQUEST",
): RideV2ProductReadback {
  if (row.creationPayloadHash !== payloadHash) {
    throw new RideError(
      "RIDE_CREATION_OPERATION_REUSED",
      "This Ride creation operation was already used with different details",
    );
  }
  return requireV2ProductReadback(row, actor);
}

export class PrismaRideOfferRepository
  implements RideOfferRepository, RideParticipationRepository, RideMeetingPointRepository
{
  constructor(private readonly db: PrismaClient) {}

  async listPublicV2(input: RideV2ListQuery) {
    const limit = input.limit ?? 20;
    const rows = await this.db.rideOffer.findMany({
      where: {
        ...productPageWhere(input),
        status: { in: ["OPEN", "FULL"] },
        departureAt: { gt: new Date() },
      },
      select: { ...publicRideOfferSelect, productId: true },
      orderBy: { id: "asc" },
      take: limit + 1,
    });
    return productPage(rows, limit, serializePublicV2Offer);
  }

  async getPublicV2(id: string) {
    const row = await this.db.rideOffer.findFirst({
      where: {
        id,
        productId: { not: null },
        status: { in: ["OPEN", "FULL"] },
        departureAt: { gt: new Date() },
      },
      select: { ...publicRideOfferSelect, productId: true },
    });
    return row ? serializePublicV2Offer(row) : null;
  }

  async listOwnerV2(userId: string, input: RideV2ListQuery) {
    const limit = input.limit ?? 20;
    const rows = await this.db.rideOffer.findMany({
      where: { ...productPageWhere(input), driverUserId: userId },
      select: { ...mineRideOfferSelect, productId: true },
      orderBy: { id: "asc" },
      take: limit + 1,
    });
    const accepted = await listAcceptedSeatCounts(this.db, rows.slice(0, limit));
    return productPage(rows, limit, (row) => serializeMineV2Offer(row, accepted.get(row.id) ?? 0));
  }

  async getOwnerV2(id: string, userId: string) {
    const row = await this.db.rideOffer.findFirst({
      where: { id, productId: { not: null }, driverUserId: userId },
      select: { ...ownerRideOfferSelect, productId: true, matchEventId: true },
    });
    return row ? serializeOwnerV2Offer(row) : null;
  }

  async getAuthorizedHistoryV2(id: string, userId: string) {
    const row = await this.db.rideOffer.findFirst({
      where: {
        id,
        productId: { not: null },
        OR: [{ driverUserId: userId }, { participations: { some: { passengerUserId: userId } } }],
      },
      select: { ...publicRideOfferSelect, productId: true },
    });
    return row ? serializePublicV2Offer(row) : null;
  }

  async listParticipatingV2(userId: string, input: RideV2ListQuery) {
    const limit = input.limit ?? 20;
    const { cursor, ...offerQuery } = input;
    const rows = await this.db.rideParticipation.findMany({
      where: {
        passengerUserId: userId,
        rideOffer: productPageWhere(offerQuery),
        ...(cursor ? { id: { gt: cursor } } : {}),
      },
      select: {
        ...rideParticipationSelect,
        rideOffer: { select: { ...publicRideOfferSelect, productId: true } },
      },
      orderBy: { id: "asc" },
      take: limit + 1,
    });
    return productPage(rows, limit, (row) => ({
      ...serializeRideParticipation(row),
      offer: serializePublicV2Offer(row.rideOffer),
    }));
  }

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
    const acceptedSeatsByOfferId = await listAcceptedSeatCounts(this.db, pageRows);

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

  /** Live callers omit trusted facts so they resolve inside this transaction. */
  async createV2(
    driverUserId: string,
    input: Omit<RideOfferCreateInput, "context" | "destination" | "compensationTerms">,
    productState: unknown,
    facts?: RideV2EligibilityFacts,
    creation?: { operationId: string; payloadHash: string },
  ): Promise<RideV2ProductReadback> {
    try {
      return await inRideProductTransaction(this.db, async (tx) => {
        if (creation) {
          const replay = await tx.rideOffer.findUnique({
            where: {
              driverUserId_creationOperationId: {
                driverUserId,
                creationOperationId: creation.operationId,
              },
            },
            select: { ...rideProductStateSelect, creationPayloadHash: true },
          });
          if (replay) return creationReplay(replay, creation.payloadHash, "OFFER");
        }
        const trip = validateRideV2Trip(
          productState,
          facts ?? (await resolveRideProductFacts(tx, driverUserId, productState)),
        );
        if (trip.actor !== "OFFER") {
          throw new RideError(
            "RIDE_PRODUCT_ACTOR_INCOMPATIBLE",
            "Product actor differs from repository",
          );
        }
        const row = await tx.rideOffer.create({
          data: {
            driverUserId,
            ...offerCreateFields(input),
            context: null,
            productId: trip.productId,
            ...(creation
              ? {
                  creationOperationId: creation.operationId,
                  creationPayloadHash: creation.payloadHash,
                }
              : {}),
            ...rideV2MutableProductData(trip),
          },
          select: rideProductStateSelect,
        });
        return requireV2ProductReadback(row, "OFFER");
      });
    } catch (error) {
      if (creation && isUniqueViolation(error)) {
        const replay = await this.db.rideOffer.findUnique({
          where: {
            driverUserId_creationOperationId: {
              driverUserId,
              creationOperationId: creation.operationId,
            },
          },
          select: { ...rideProductStateSelect, creationPayloadHash: true },
        });
        if (replay) return creationReplay(replay, creation.payloadHash, "OFFER");
      }
      throw error;
    }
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
    facts?: RideV2EligibilityFacts,
    fields: RideV2FieldsPatch<RideV2OfferFields> = {},
  ): Promise<RideV2ProductReadback | null> {
    return inRideProductTransaction(this.db, async (tx) => {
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
      const effective =
        patch && typeof patch === "object"
          ? {
              ...current.trip,
              ...Object.fromEntries(
                Object.entries(patch).filter(([, value]) => value !== undefined),
              ),
            }
          : current.trip;
      const next = applyRideV2TripPatch(
        current.trip,
        patch,
        facts ?? (await resolveRideProductFacts(tx, driverUserId, effective)),
      );
      const now = new Date();
      if (locked.departureAt <= now || (fields.departureAt && new Date(fields.departureAt) <= now))
        return null;
      if (!(await prepareOfferFieldsUpdate(tx, rideId, fields))) return null;
      const updated = await tx.rideOffer.update({
        where: { id: rideId },
        data: { ...offerPatchFields(fields), ...rideV2MutableProductData(next) },
        select: rideProductStateSelect,
      });
      if (fields.totalSeats !== undefined) await refreshRideOfferCapacityStatus(tx, rideId);
      return requireV2ProductReadback(updated, "OFFER");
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

      if (!(await prepareOfferFieldsUpdate(tx, rideOfferId, input))) return null;

      await tx.rideOffer.update({
        where: { id: rideOfferId },
        data: {
          ...(input.destination ? rideDestinationData(input.destination) : {}),
          ...offerPatchFields(input),
          ...(input.context !== undefined ? { context: input.context } : {}),
          ...(input.compensationTerms !== undefined
            ? rideCompensationData(input.compensationTerms)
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
    return this.transitionStatus(rideOfferId, driverUserId, status, "legacy");
  }

  async updateStatusV2(
    rideOfferId: string,
    driverUserId: string,
    status: RideOfferStatus,
  ): Promise<OwnerRideV2Offer | null> {
    return this.transitionStatus(rideOfferId, driverUserId, status, "v2");
  }

  private async transitionStatus(
    rideOfferId: string,
    driverUserId: string,
    status: RideOfferStatus,
    version: "legacy",
  ): Promise<RideOfferForOwnerRecord | null>;
  private async transitionStatus(
    rideOfferId: string,
    driverUserId: string,
    status: RideOfferStatus,
    version: "v2",
  ): Promise<OwnerRideV2Offer | null>;
  private async transitionStatus(
    rideOfferId: string,
    driverUserId: string,
    status: RideOfferStatus,
    version: "legacy" | "v2",
  ) {
    return this.db.$transaction(async (tx) => {
      const current = await lockRideOffer(tx, rideOfferId, version);
      if (!current || current.driverUserId !== driverUserId) return null;
      if (status === "DEPARTED" && current.departureAt <= new Date()) return null;

      assertRideOfferStatusTransition(current.status, status);

      await tx.rideOffer.update({
        where: { id: rideOfferId },
        data: { status },
        select: { ...ownerRideOfferSelect, productId: true, matchEventId: true },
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
        select: { ...ownerRideOfferSelect, productId: true, matchEventId: true },
      });
      return version === "v2" ? serializeOwnerV2Offer(final) : serializeOwnerRideOffer(final);
    });
  }

  async requestParticipation(
    rideOfferId: string,
    passengerUserId: string,
    input: RideParticipationRequestInput,
  ): Promise<RideParticipation | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, rideOfferId, "all");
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
      where: { rideOfferId, passengerUserId },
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
      const offer = await lockRideOffer(tx, input.rideOfferId, "all");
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
      const offer = await lockRideOffer(tx, input.rideOfferId, "all");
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
              select: { driverUserId: true, status: true, departureAt: true },
            },
          },
        },
      },
    });
    if (
      !row ||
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

  async listPublicV2(input: RideV2ListQuery) {
    const limit = input.limit ?? 20;
    const rows = await this.db.rideRequest.findMany({
      where: {
        ...productPageWhere(input),
        status: "OPEN",
        expiresAt: { gt: new Date() },
        audienceScope: "GLOBAL",
      },
      select: { ...publicRideRequestSelect, productId: true },
      orderBy: { id: "asc" },
      take: limit + 1,
    });
    return productPage(rows, limit, serializePublicV2Request);
  }

  async getPublicV2(id: string) {
    const row = await this.db.rideRequest.findFirst({
      where: {
        id,
        productId: { not: null },
        status: "OPEN",
        expiresAt: { gt: new Date() },
        audienceScope: "GLOBAL",
      },
      select: { ...publicRideRequestSelect, productId: true },
    });
    return row ? serializePublicV2Request(row) : null;
  }

  async listOwnerV2(userId: string, input: RideV2ListQuery) {
    const limit = input.limit ?? 20;
    const rows = await this.db.rideRequest.findMany({
      where: { ...productPageWhere(input), requesterUserId: userId },
      select: { ...ownerRideRequestSelect, productId: true, matchEventId: true },
      orderBy: { id: "asc" },
      take: limit + 1,
    });
    return productPage(rows, limit, serializeOwnerV2Request);
  }

  async getOwnerV2(id: string, userId: string) {
    const row = await this.db.rideRequest.findFirst({
      where: { id, productId: { not: null }, requesterUserId: userId },
      select: { ...ownerRideRequestSelect, productId: true, matchEventId: true },
    });
    return row ? serializeOwnerV2Request(row) : null;
  }

  async listCommunityV2(viewerUserId: string, communityId: string, input: RideV2ListQuery) {
    const limit = input.limit ?? 20;
    const rows = await this.db.rideRequest.findMany({
      where: {
        ...productPageWhere(input),
        ...communityProductVisibility(communityId, viewerUserId),
      },
      select: { ...publicRideRequestSelect, productId: true },
      orderBy: { id: "asc" },
      take: limit + 1,
    });
    return productPage(rows, limit, serializePublicV2Request);
  }

  async getCommunityV2(id: string, viewerUserId: string, communityId: string) {
    const row = await this.db.rideRequest.findFirst({
      where: {
        id,
        productId: { not: null },
        ...communityProductVisibility(communityId, viewerUserId),
      },
      select: { ...publicRideRequestSelect, productId: true },
    });
    return row ? serializePublicV2Request(row) : null;
  }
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

  /** Live callers omit trusted facts so they resolve inside this transaction. */
  async createV2(
    requesterUserId: string,
    input: Omit<RideRequestCreateInput, "context" | "destination" | "compensationTerms">,
    productState: unknown,
    facts?: RideV2EligibilityFacts,
    creation?: { operationId: string; payloadHash: string },
  ): Promise<RideV2ProductReadback> {
    try {
      return await inRideProductTransaction(this.db, async (tx) => {
        if (creation) {
          const replay = await tx.rideRequest.findUnique({
            where: {
              requesterUserId_creationOperationId: {
                requesterUserId,
                creationOperationId: creation.operationId,
              },
            },
            select: { ...rideProductStateSelect, creationPayloadHash: true },
          });
          if (replay) return creationReplay(replay, creation.payloadHash, "REQUEST");
        }
        const trip = validateRideV2Trip(
          productState,
          facts ?? (await resolveRideProductFacts(tx, requesterUserId, productState)),
        );
        if (trip.actor !== "REQUEST") {
          throw new RideError(
            "RIDE_PRODUCT_ACTOR_INCOMPATIBLE",
            "Product actor differs from repository",
          );
        }
        const audience = await resolveAudienceForWrite(tx, requesterUserId, input.audience);
        const row = await tx.rideRequest.create({
          data: {
            requesterUserId,
            ...requestCreateFields(input, audience),
            context: null,
            productId: trip.productId,
            ...(creation
              ? {
                  creationOperationId: creation.operationId,
                  creationPayloadHash: creation.payloadHash,
                }
              : {}),
            ...rideV2MutableProductData(trip),
          },
          select: rideProductStateSelect,
        });
        return requireV2ProductReadback(row, "REQUEST");
      });
    } catch (error) {
      if (creation && isUniqueViolation(error)) {
        const replay = await this.db.rideRequest.findUnique({
          where: {
            requesterUserId_creationOperationId: {
              requesterUserId,
              creationOperationId: creation.operationId,
            },
          },
          select: { ...rideProductStateSelect, creationPayloadHash: true },
        });
        if (replay) return creationReplay(replay, creation.payloadHash, "REQUEST");
      }
      throw error;
    }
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
    facts?: RideV2EligibilityFacts,
    fields: RideV2FieldsPatch<RideV2RequestFields> = {},
  ): Promise<RideV2ProductReadback | null> {
    return inRideProductTransaction(this.db, async (tx) => {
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
      const effective =
        patch && typeof patch === "object"
          ? {
              ...current.trip,
              ...Object.fromEntries(
                Object.entries(patch).filter(([, value]) => value !== undefined),
              ),
            }
          : current.trip;
      const next = applyRideV2TripPatch(
        current.trip,
        patch,
        facts ?? (await resolveRideProductFacts(tx, requesterUserId, effective)),
      );
      if (
        locked.expiresAt <= new Date() ||
        (fields.expiresAt && new Date(fields.expiresAt) <= new Date())
      )
        return null;
      const audience = fields.audience
        ? await replaceRequestAudience(tx, rideId, requesterUserId, fields.audience)
        : null;
      const updated = await tx.rideRequest.update({
        where: { id: rideId },
        data: { ...requestPatchFields(fields, audience), ...rideV2MutableProductData(next) },
        select: rideProductStateSelect,
      });
      return requireV2ProductReadback(updated, "REQUEST");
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
        ? await replaceRequestAudience(tx, rideRequestId, requesterUserId, input.audience)
        : null;
      const updated = await tx.rideRequest.update({
        where: { id: rideRequestId },
        data: {
          ...(input.destination ? rideDestinationData(input.destination) : {}),
          ...requestPatchFields(input, audience),
          ...(input.context !== undefined ? { context: input.context } : {}),
          ...(input.compensationTerms !== undefined
            ? rideCompensationData(input.compensationTerms)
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
    return this.transitionStatus(rideRequestId, requesterUserId, status, "legacy");
  }

  async updateStatusV2(
    rideRequestId: string,
    requesterUserId: string,
    status: RideRequestStatus,
  ): Promise<OwnerRideV2Request | null> {
    return this.transitionStatus(rideRequestId, requesterUserId, status, "v2");
  }

  private async transitionStatus(
    rideRequestId: string,
    requesterUserId: string,
    status: RideRequestStatus,
    version: "legacy",
  ): Promise<RideRequestForOwner | null>;
  private async transitionStatus(
    rideRequestId: string,
    requesterUserId: string,
    status: RideRequestStatus,
    version: "v2",
  ): Promise<OwnerRideV2Request | null>;
  private async transitionStatus(
    rideRequestId: string,
    requesterUserId: string,
    status: RideRequestStatus,
    version: "legacy" | "v2",
  ) {
    return this.db.$transaction(async (tx) => {
      const current = await lockRideRequest(tx, rideRequestId, version);
      if (!current) return null;
      if (current.requesterUserId !== requesterUserId) return null;
      if (status !== "CANCELLED" && current.expiresAt <= new Date()) return null;

      assertRideRequestStatusTransition(current.status, status);

      const updated = await tx.rideRequest.update({
        where: { id: rideRequestId, status: current.status },
        data: { status },
        select: { ...ownerRideRequestSelect, productId: true, matchEventId: true },
      });

      return version === "v2"
        ? serializeOwnerV2Request(updated)
        : serializeOwnerRideRequest(updated);
    });
  }
}

function requireV2ProductReadback(
  row: Parameters<typeof readRideProductState>[0],
  actor: "OFFER" | "REQUEST",
): RideV2ProductReadback {
  const state = readRideProductState(row, actor);
  if (state.kind !== "V2") throw new Error("Expected a Ride V2 row");
  return state;
}

async function prepareOfferFieldsUpdate(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  input: RideV2FieldsPatch<RideV2OfferFields>,
) {
  if (
    input.totalSeats !== undefined &&
    input.totalSeats < (await acceptedSeatCount(tx, rideOfferId))
  )
    return false;
  if (input.waypoints !== undefined)
    await tx.rideOfferWaypoint.deleteMany({ where: { rideOfferId } });
  return true;
}

async function replaceRequestAudience(
  tx: Prisma.TransactionClient,
  rideRequestId: string,
  requesterUserId: string,
  audience: NonNullable<RideV2RequestFields["audience"]>,
) {
  const resolved = await resolveAudienceForWrite(tx, requesterUserId, audience);
  await tx.rideRequestCommunityAudience.deleteMany({ where: { rideRequestId } });
  return resolved;
}

function offerPatchFields(input: RideV2FieldsPatch<RideV2OfferFields>) {
  return {
    ...(input.originLocation !== undefined
      ? {
          originLocationLabel: input.originLocation?.label ?? null,
          originLatitude: input.originLocation?.latitude ?? null,
          originLongitude: input.originLocation?.longitude ?? null,
        }
      : {}),
    ...(input.originAreaLabel !== undefined ? { originAreaLabel: input.originAreaLabel } : {}),
    ...(input.departureAt !== undefined ? { departureAt: new Date(input.departureAt) } : {}),
    ...(input.totalSeats !== undefined ? { totalSeats: input.totalSeats } : {}),
    ...(input.vehicleMake !== undefined ? { vehicleMake: input.vehicleMake } : {}),
    ...(input.vehicleModel !== undefined ? { vehicleModel: input.vehicleModel } : {}),
    ...(input.vehicleColor !== undefined ? { vehicleColor: input.vehicleColor } : {}),
    ...(input.note !== undefined ? { note: input.note } : {}),
    ...(input.waypoints !== undefined
      ? { waypoints: { create: waypointCreateData(input.waypoints) } }
      : {}),
  };
}

function requestPatchFields(
  input: RideV2FieldsPatch<RideV2RequestFields>,
  audience: ResolvedRideRequestAudience | null,
) {
  return {
    ...(input.pickupAreaLabel !== undefined ? { pickupAreaLabel: input.pickupAreaLabel } : {}),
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
  };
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

async function lockRideOffer(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  version: "legacy" | "v2" | "all" = "legacy",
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
    Prisma.sql`SELECT id, "driverUserId" AS "driverUserId", status, "totalSeats" AS "totalSeats", "departureAt" AS "departureAt" FROM "RideOffer" WHERE id = ${rideOfferId} ${version === "all" ? Prisma.empty : version === "legacy" ? Prisma.sql`AND "productId" IS NULL` : Prisma.sql`AND "productId" IS NOT NULL`} FOR UPDATE`,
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

function productPageWhere(input: RideV2ListQuery) {
  return {
    productId: input.product ?? { not: null },
    ...(input.cursor ? { id: { gt: input.cursor } } : {}),
    ...(input.destinationPlaceId ? { destinationPlaceId: input.destinationPlaceId } : {}),
  };
}

function productPage<Row extends { id: string }, T>(
  rows: Row[],
  limit: number,
  project: (row: Row) => T,
) {
  const items = rows.slice(0, limit).map(project);
  return { items, nextCursor: rows.length > limit ? (rows[limit - 1]?.id ?? null) : null };
}

function communityProductVisibility(communityId: string, viewerUserId: string) {
  return {
    audienceScope: "COMMUNITY",
    status: "OPEN",
    expiresAt: { gt: new Date() },
    communityAudiences: {
      some: {
        communityId,
        community: {
          status: "ACTIVE",
          memberships: { some: { userId: viewerUserId, leftAt: null } },
        },
      },
    },
    requester: {
      communityMemberships: {
        some: { communityId, leftAt: null, community: { status: "ACTIVE" } },
      },
    },
  } as const satisfies Prisma.RideRequestWhereInput;
}

async function listAcceptedSeatCounts(db: PrismaClient, pageRows: { id: string }[]) {
  const acceptedSeatCounts = await db.rideParticipation.groupBy({
    by: ["rideOfferId"],
    where: { rideOfferId: { in: pageRows.map((row) => row.id) }, status: "ACCEPTED" },
    _sum: { seatCount: true },
  });
  return new Map(acceptedSeatCounts.map((entry) => [entry.rideOfferId, entry._sum.seatCount ?? 0]));
}
