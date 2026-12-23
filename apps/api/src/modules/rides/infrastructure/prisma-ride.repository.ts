import { enqueueRideNotices, seatNotice } from "./ride-lifecycle-outbox.js";
import { Prisma, createRideEligibility, type PrismaClient } from "@hooma/database";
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
  RideStop,
  RideParticipation,
  RideParticipationForPassenger,
  RideParticipationForPassengerList,
  RideParticipationRequestInput,
  RideParticipationCancelReason,
  RideParticipationStatus,
  RideCommunityBoardFeed,
  RideCommunityBoardOffer,
  RideCommunityKind,
  RideCommunityTargets,
  RideRequestCommunityFeed,
  RideRequestCommunityFeedItem,
  RideRequestCreateInput,
  RideRequestForOwner,
  RideRequestForOwnerList,
  RideRequestStatus,
  RideDestinationInput,
  RideEndpointPolicy,
  RideMatchDayLeg,
  RideWaypoint,
  RidePickupInput,
} from "@hooma/contracts/rides";
import type {
  RideMeetingPointRepository,
  RideOfferCreateRecord,
  RideOfferJourneyState,
  RideOfferListInput,
  RideOfferForOwnerRecord,
  RideOfferRepository,
  RideOfferUpdateRecord,
  RideParticipationRepository,
} from "../application/ride-offer.repository.js";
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
  activeAthletesCommunities,
  communityRequestAudienceWhere,
} from "./ride-community-audience.js";
import {
  rideRequestDestinationMapLocation,
  rideRequestDestinationMapSelect,
} from "./ride-destination-map-location.js";
import {
  assertDriverCanReceivePassenger,
  assertRideOfferStatusTransition,
  assertRideParticipationStatusTransition,
  assertRideRequestStatusTransition,
  canViewRideMeetingPoint,
  isAcceptedParticipationLive,
} from "../domain/ride-policy.js";
import { RideError } from "../domain/ride-error.js";
import {
  readOfferDestinationDropoff,
  readOfferStops,
  type AgreedDropoff,
} from "./ride-agreed-dropoff.js";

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
  vehicleYear: true,
  note: true,
  termsVersion: true,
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
  vehicleYear: true,
  note: true,
  termsVersion: true,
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
  matchDayLeg: true,
  originPlaceId: true,
  originEventId: true,
  originLocationLabel: true,
  originLatitude: true,
  originLongitude: true,
  driverUserId: true,
  completedAt: true,
  endedEarlyAt: true,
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
      cancelReason: true,
      completedAt: true,
      driverConfirmedPickupAt: true,
      passengerConfirmedPickupAt: true,
      dropoffLabel: true,
      dropoffLatitude: true,
      dropoffLongitude: true,
      agreedTermsVersion: true,
    },
  },
});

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

const rideParticipationSelect = Prisma.validator<Prisma.RideParticipationSelect>()({
  id: true,
  rideOfferId: true,
  passengerUserId: true,
  seatCount: true,
  status: true,
  requestedAt: true,
  respondedAt: true,
  cancelledAt: true,
  cancelReason: true,
  completedAt: true,
  driverConfirmedPickupAt: true,
  passengerConfirmedPickupAt: true,
  dropoffLabel: true,
  dropoffLatitude: true,
  dropoffLongitude: true,
  agreedTermsVersion: true,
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

  async listForCommunityBoard(
    userId: string,
    communityId: string,
    limit: number,
    kind: RideCommunityKind = "HOOMA",
  ): Promise<RideCommunityBoardOffer[]> {
    const athlete = kind === "ATHLETES";
    const audienceTable = athlete
      ? Prisma.sql`"RideOfferAthletesAudience"`
      : Prisma.sql`"RideOfferCommunityAudience"`;
    const communityTable = athlete ? Prisma.sql`"AthletesCommunity"` : Prisma.sql`"Community"`;
    const membershipTable = athlete
      ? Prisma.sql`"AthletesMembership"`
      : Prisma.sql`"CommunityMembership"`;
    const targetColumn = athlete ? Prisma.sql`"athletesCommunityId"` : Prisma.sql`"communityId"`;
    const rows = await this.db.$queryRaw<
      Array<
        Omit<RideCommunityBoardOffer, "departureAt" | "hasVehiclePhoto"> & {
          departureAt: Date;
          hasVehiclePhoto: boolean;
        }
      >
    >`
      SELECT offer.id, offer."originAreaLabel", offer."departureAt",
        COALESCE(event.title, place.name, offer."customDestinationLabel") AS "destinationLabel",
        (offer."totalSeats" - seats.occupied)::integer AS "availableSeats",
        EXISTS (SELECT 1 FROM "RideOfferVehiclePhoto" photo WHERE photo."rideOfferId" = offer.id)
          AS "hasVehiclePhoto"
      FROM ${audienceTable} audience
      JOIN ${communityTable} community ON community.id = audience.${targetColumn} AND community.status = 'ACTIVE'
      JOIN "RideOffer" offer ON offer.id = audience."rideOfferId"
      LEFT JOIN "Event" event ON event.id = offer."eventId"
      LEFT JOIN "Place" place ON place.id = offer."destinationPlaceId"
      CROSS JOIN LATERAL (
        SELECT COALESCE(SUM(p."seatCount"), 0) AS occupied
        FROM "RideParticipation" p
        WHERE p."rideOfferId" = offer.id AND p.status = 'ACCEPTED'
      ) seats
      WHERE audience.${targetColumn} = ${communityId}
        AND offer.status = 'OPEN'
        AND offer."departureAt" > CAST(${new Date().toISOString()} AS timestamp)
        AND offer."totalSeats" > seats.occupied
        AND EXISTS (
          SELECT 1 FROM ${membershipTable} m
          WHERE m.${targetColumn} = community.id AND m."userId" = ${userId} AND m."leftAt" IS NULL
        )
        AND EXISTS (
          SELECT 1 FROM ${membershipTable} m
          WHERE m.${targetColumn} = community.id AND m."userId" = offer."driverUserId" AND m."leftAt" IS NULL
        )
      ORDER BY offer."departureAt", offer.id
      LIMIT ${limit}
    `;
    return rows.map(({ hasVehiclePhoto, departureAt, ...row }) => ({
      ...row,
      departureAt: departureAt.toISOString(),
      ...(hasVehiclePhoto ? { hasVehiclePhoto: true as const } : {}),
    }));
  }

  async getCommunityTargets(userId: string, offerId: string) {
    const offer = await this.db.rideOffer.findFirst({
      where: { id: offerId, driverUserId: userId },
      select: {
        communityAudiences: { select: { communityId: true }, orderBy: { communityId: "asc" } },
        athletesAudiences: {
          select: { athletesCommunityId: true },
          orderBy: { athletesCommunityId: "asc" },
        },
      },
    });
    if (!offer) throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    return {
      communityIds: offer.communityAudiences.map(({ communityId }) => communityId),
      athletesCommunityIds: offer.athletesAudiences.map(
        ({ athletesCommunityId }) => athletesCommunityId,
      ),
    };
  }

  async setCommunityTargets(userId: string, offerId: string, targets: RideCommunityTargets) {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, offerId);
      if (!offer || offer.driverUserId !== userId)
        throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
      if (!["OPEN", "FULL"].includes(offer.status) || offer.departureAt <= new Date())
        throw new RideError("RIDE_OFFER_NOT_MUTABLE", "Ride offer is closed to community sharing");

      const { communityIds: ids, athletesCommunityIds } = await requireSelectedCommunities(
        tx,
        userId,
        targets,
      );
      await tx.rideOfferAthletesAudience.deleteMany({
        where: { rideOfferId: offerId, athletesCommunityId: { notIn: athletesCommunityIds } },
      });
      if (athletesCommunityIds.length) {
        await tx.rideOfferAthletesAudience.createMany({
          data: athletesCommunityIds.map((athletesCommunityId) => ({
            rideOfferId: offerId,
            athletesCommunityId,
          })),
          skipDuplicates: true,
        });
      }
      await tx.rideOfferCommunityAudience.deleteMany({
        where: { rideOfferId: offerId, communityId: { notIn: ids } },
      });
      if (ids.length) {
        await tx.rideOfferCommunityAudience.createMany({
          data: ids.map((communityId) => ({ rideOfferId: offerId, communityId })),
          skipDuplicates: true,
        });
      }
      return { communityIds: ids, athletesCommunityIds };
    });
  }

  async listPublic(input: RideOfferListInput): Promise<PublicRideOfferList> {
    const now = new Date();
    const rows = await this.db.rideOffer.findMany({
      where: {
        status: "OPEN",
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
      where: { driverUserId },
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
      where: { id: rideOfferId, driverUserId },
      select: ownerRideOfferSelect,
    });

    return row ? serializeOwnerRideOffer(row) : null;
  }

  async listStopsForViewer(
    rideOfferId: string,
    viewerUserId: string,
  ): Promise<readonly RideStop[] | null> {
    // One snapshot for the permission fact and the stops it authorizes.
    return this.db.$transaction(
      async (tx) => {
        const offer = await tx.rideOffer.findUnique({
          where: { id: rideOfferId },
          select: {
            driverUserId: true,
            participations: {
              where: { passengerUserId: viewerUserId, status: { in: ["ACCEPTED", "COMPLETED"] } },
              select: { id: true },
              take: 1,
            },
          },
        });
        if (!offer) return null;
        if (offer.driverUserId !== viewerUserId && offer.participations.length === 0) return null;
        return readOfferStops(tx, rideOfferId);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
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
    input: RideOfferCreateRecord,
  ): Promise<RideOfferForOwnerRecord> {
    const registeredVehicle = input.registeredVehicleReviewedAt
      ? await this.db.rideDriverProfile.findFirst({
          where: {
            userId: driverUserId,
            updatedAt: new Date(input.registeredVehicleReviewedAt),
            vehicleMake: input.vehicleMake ?? "",
            vehicleModel: input.vehicleModel ?? "",
            vehicleYear: input.vehicleYear ?? null,
            vehicleColor: input.vehicleColor ?? null,
            registrationPlate: { not: null },
            safetyAcceptedAt: { not: null },
          },
          select: { registeredVehicleKey: true },
        })
      : null;
    const created = await this.db.rideOffer.create({
      data: {
        driverUserId,
        context: input.context ?? "MATCHDAY",
        matchDayLeg: input.matchDayLeg ?? null,
        ...rideDestinationData(input.destination),
        originAreaLabel: input.originAreaLabel,
        originLocationLabel: input.originLocation?.label ?? null,
        originLatitude: input.originLocation?.latitude ?? null,
        originLongitude: input.originLocation?.longitude ?? null,
        originPlaceId: input.originPlaceId ?? null,
        originEventId: input.originEventId ?? null,
        departureAt: new Date(input.departureAt),
        totalSeats: input.totalSeats,
        ...offerCompensationData(input.compensationTerms ?? { type: "FREE" }),
        registeredVehicleKey: registeredVehicle?.registeredVehicleKey ?? null,
        vehicleMake: input.vehicleMake ?? null,
        vehicleModel: input.vehicleModel ?? null,
        vehicleColor: input.vehicleColor ?? null,
        vehicleYear: input.vehicleYear ?? null,
        note: input.note ?? null,
        waypoints: { create: waypointCreateData(input.waypoints ?? []) },
      },
      select: ownerRideOfferSelect,
    });

    return serializeOwnerRideOffer(created);
  }

  async getJourneyState(
    rideOfferId: string,
    driverUserId: string,
  ): Promise<RideOfferJourneyState | null> {
    const row = await this.db.rideOffer.findFirst({
      where: { id: rideOfferId, driverUserId },
      select: {
        context: true,
        matchDayLeg: true,
        eventId: true,
        destinationPlaceId: true,
        customDestinationLabel: true,
        customDestinationLatitude: true,
        customDestinationLongitude: true,
        originPlaceId: true,
        originEventId: true,
        originLocationLabel: true,
        originLatitude: true,
        originLongitude: true,
      },
    });
    if (!row) return null;
    return {
      context: row.context,
      matchDayLeg: row.matchDayLeg,
      destination: storedDestination(row),
      pickup: storedPickup(row),
    };
  }

  async update(
    rideOfferId: string,
    driverUserId: string,
    input: RideOfferUpdateRecord,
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

      // Booking terms: once a seat is requested or accepted, the origin, destination, departure, stops (beyond
      // appending), compensation and vehicle cannot change under it. Anything that does change the terms bumps
      // the version, so a request prepared against the old terms is refused instead of silently agreeing to new ones.
      const termsChanged = await offerTermsChange(tx, rideOfferId, input);
      if (termsChanged) {
        const live = await tx.rideParticipation.count({
          where: { rideOfferId, status: { in: ["REQUESTED", "ACCEPTED"] } },
        });
        if (live > 0 && termsChanged.locked) {
          throw new RideError(
            "RIDE_OFFER_TERMS_LOCKED",
            "This Ride has booked or requested seats: its origin, destination, time, stops, price and vehicle cannot change. Cancel those seats first, or add stops after the existing ones.",
          );
        }
      }

      const appendFrom = termsChanged && !termsChanged.locked ? termsChanged.appendFrom : null;
      const replaceWaypoints =
        input.waypoints !== undefined && termsChanged !== null && appendFrom === null;
      if (replaceWaypoints) {
        await tx.rideOfferWaypoint.deleteMany({ where: { rideOfferId } });
      }

      await tx.rideOffer.update({
        where: { id: rideOfferId },
        data: {
          ...(termsChanged ? { termsVersion: { increment: 1 } } : {}),
          ...(termsChanged?.locked && termsChanged.vehicleChanged
            ? { registeredVehicleKey: null }
            : {}),
          ...(input.destination ? rideDestinationData(input.destination) : {}),
          ...(input.originLocation !== undefined
            ? {
                originLocationLabel: input.originLocation?.label ?? null,
                originLatitude: input.originLocation?.latitude ?? null,
                originLongitude: input.originLocation?.longitude ?? null,
                originPlaceId: input.originPlaceId ?? null,
                originEventId: input.originEventId ?? null,
              }
            : {}),
          ...(input.originAreaLabel !== undefined
            ? { originAreaLabel: input.originAreaLabel }
            : {}),
          ...(input.departureAt !== undefined ? { departureAt: new Date(input.departureAt) } : {}),
          ...(input.totalSeats !== undefined ? { totalSeats: input.totalSeats } : {}),
          ...(input.context !== undefined ? { context: input.context } : {}),
          ...(input.compensationTerms !== undefined
            ? offerCompensationData(input.compensationTerms)
            : {}),
          ...(input.vehicleMake !== undefined ? { vehicleMake: input.vehicleMake } : {}),
          ...(input.vehicleModel !== undefined ? { vehicleModel: input.vehicleModel } : {}),
          ...(input.vehicleColor !== undefined ? { vehicleColor: input.vehicleColor } : {}),
          ...(input.vehicleYear !== undefined ? { vehicleYear: input.vehicleYear } : {}),
          ...(input.note !== undefined ? { note: input.note } : {}),
          ...(replaceWaypoints || appendFrom !== null
            ? {
                waypoints: {
                  create: waypointCreateData(
                    appendFrom === null ? input.waypoints! : input.waypoints!.slice(appendFrom),
                  ),
                },
              }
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
    options: { readonly endedEarly?: boolean } = {},
  ): Promise<RideOfferForOwnerRecord | null> {
    return this.db.$transaction(async (tx) => {
      const current = await lockRideOffer(tx, rideOfferId);
      if (!current || current.driverUserId !== driverUserId) return null;

      // A completed Offer is terminal and its outcome is stable: a repeated completion request (normal or
      // early) changes nothing, so completedAt and endedEarlyAt are never overwritten and a normally completed
      // ride is never turned into an early-ended one.
      if (status === "COMPLETED" && current.status === "COMPLETED") {
        const settled = await tx.rideOffer.findUniqueOrThrow({
          where: { id: rideOfferId },
          select: ownerRideOfferSelect,
        });
        return serializeOwnerRideOffer(settled);
      }

      // Past pickup time only an Offer that still carries an accepted seat can be confirmed as departed
      // (the Worker leaves exactly those Offers open); an abandoned Offer is left to expire.
      if (status === "DEPARTED" && current.departureAt <= new Date()) {
        const acceptedSeats = await tx.rideParticipation.count({
          where: { rideOfferId, status: "ACCEPTED" },
        });
        if (!acceptedSeats) return null;
      }

      assertRideOfferStatusTransition(current.status, status);

      const now = new Date();
      // The actual first departure is recorded once. A repeated DEPARTED request (the transition table
      // accepts from === to) must not move the instant, and a historical Offer keeps its unknown null.
      const firstDeparture = status === "DEPARTED" && current.status !== "DEPARTED";
      await tx.rideOffer.update({
        where: { id: rideOfferId },
        data:
          status === "COMPLETED"
            ? {
                status,
                completedAt: now,
                ...(options.endedEarly ? { endedEarlyAt: now } : {}),
              }
            : firstDeparture
              ? { status, departedAt: now }
              : { status },
        select: ownerRideOfferSelect,
      });

      async function changeSeats(
        where: Prisma.RideParticipationWhereInput,
        data: Prisma.RideParticipationUpdateManyMutationInput,
      ) {
        const changed = await tx.rideParticipation.updateManyAndReturn({
          where,
          data,
          select: { id: true, passengerUserId: true, attemptNumber: true, status: true },
        });
        await enqueueRideNotices(
          tx,
          changed.map((seat) => seatNotice(rideOfferId, seat, driverUserId, driverUserId, now)),
        );
      }

      if (status === "CANCELLED" || status === "EXPIRED") {
        await changeSeats(
          { rideOfferId, status: { in: ["REQUESTED", "ACCEPTED"] } },
          participationStatusData("CANCELLED", now, status === "CANCELLED" ? "DRIVER" : "EXPIRED"),
        );
      } else if (status === "DEPARTED") {
        // Pending requests are closed when the driver departs without having accepted them.
        await changeSeats(
          { rideOfferId, status: "REQUESTED" },
          participationStatusData("CANCELLED", now, "DRIVER"),
        );
      } else if (status === "COMPLETED") {
        await changeSeats(
          { rideOfferId, status: "REQUESTED" },
          participationStatusData("CANCELLED", now, "RIDE_ENDED"),
        );
        // An Offer whose departure was recorded (every Offer departed since the instant was introduced) has
        // pickup confirmations to read: boarded seats complete and the rest close as RIDE_ENDED. A historical
        // Offer without a recorded departure has no boarding evidence at all, so its accepted seats complete
        // exactly as before; nothing is inferred and nothing is cancelled on missing evidence. Seats that
        // already completed their own journey are no longer ACCEPTED and are left untouched.
        const boarded: Prisma.RideParticipationWhereInput = {
          OR: [
            { driverConfirmedPickupAt: { not: null } },
            { passengerConfirmedPickupAt: { not: null } },
          ],
        };
        if (current.departedAt) {
          await changeSeats(
            { rideOfferId, status: "ACCEPTED", ...boarded },
            participationStatusData("COMPLETED", now),
          );
          await changeSeats(
            { rideOfferId, status: "ACCEPTED" },
            participationStatusData("CANCELLED", now, "RIDE_ENDED"),
          );
        } else {
          await changeSeats(
            { rideOfferId, status: "ACCEPTED" },
            participationStatusData("COMPLETED", now),
          );
        }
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

      const existingForTerms = await tx.rideParticipation.findUnique({
        where: { rideOfferId_passengerUserId: { rideOfferId, passengerUserId } },
        select: { status: true },
      });
      // Only a new seat, or a cancelled one requested again, agrees to terms. A repeat request on a live seat is
      // idempotent, and a rejected or completed seat is refused below, so neither is checked against the terms.
      const dropoff =
        !existingForTerms || existingForTerms.status === "CANCELLED"
          ? await agreeDropoff(tx, rideOfferId, input)
          : null;

      const existing = await tx.rideParticipation.findUnique({
        where: { rideOfferId_passengerUserId: { rideOfferId, passengerUserId } },
        select: { ...rideParticipationSelect, attemptNumber: true },
      });
      if (existing) {
        // A live request (REQUESTED / ACCEPTED) is returned unchanged: duplicate requests are idempotent.
        if (existing.status === "REQUESTED" || existing.status === "ACCEPTED") {
          return serializeRideParticipation(existing);
        }
        // A cancelled seat (the passenger's own cancel, or the driver removing an accepted seat) may be
        // requested again while the Offer is still bookable (checked above, under the Offer lock). The one
        // row per Offer/passenger is reopened as a fresh REQUESTED, so its private traces are reset: the
        // old meeting point and pickup confirmations belong to the previous seat. A driver rejection
        // (REJECTED) and a completed seat are never reopened.
        if (existing.status !== "CANCELLED") return null;
        await tx.rideMeetingPoint.deleteMany({ where: { participationId: existing.id } });
        // The reopen reuses this row, so the superseded attempt's facts are preserved first (same transaction).
        // Location is deliberately not archived: the meeting point stays private to the seat it belonged to.
        await tx.rideParticipationAttempt.create({
          data: {
            participationId: existing.id,
            passengerUserId: existing.passengerUserId,
            attemptNumber: existing.attemptNumber,
            dropoffLabel: existing.dropoffLabel,
            agreedTermsVersion: existing.agreedTermsVersion,
            seatCount: existing.seatCount,
            requestedAt: existing.requestedAt,
            respondedAt: existing.respondedAt,
            cancelledAt: existing.cancelledAt,
            cancelReason: existing.cancelReason,
            driverConfirmedPickupAt: existing.driverConfirmedPickupAt,
            passengerConfirmedPickupAt: existing.passengerConfirmedPickupAt,
          },
        });
        const reopened = await tx.rideParticipation.update({
          where: { id: existing.id },
          data: {
            status: "REQUESTED",
            seatCount: input.seatCount,
            attemptNumber: { increment: 1 },
            agreedTermsVersion: dropoff?.termsVersion ?? null,
            ...dropoffWriteData(dropoff),
            requestedAt: new Date(),
            respondedAt: null,
            cancelledAt: null,
            cancelReason: null,
            completedAt: null,
            driverConfirmedPickupAt: null,
            passengerConfirmedPickupAt: null,
          },
          select: { ...rideParticipationSelect, attemptNumber: true },
        });
        await enqueueRideNotices(tx, [
          seatNotice(
            rideOfferId,
            reopened,
            passengerUserId,
            offer.driverUserId,
            reopened.requestedAt,
          ),
        ]);
        return serializeRideParticipation(reopened);
      }

      const participation = await tx.rideParticipation.create({
        data: {
          rideOfferId,
          passengerUserId,
          seatCount: input.seatCount,
          agreedTermsVersion: dropoff?.termsVersion ?? null,
          ...dropoffWriteData(dropoff),
        },
        select: { ...rideParticipationSelect, attemptNumber: true },
      });

      await enqueueRideNotices(tx, [
        seatNotice(
          rideOfferId,
          participation,
          passengerUserId,
          offer.driverUserId,
          participation.requestedAt,
        ),
      ]);
      return serializeRideParticipation(participation);
    });
  }

  async listForPassenger(
    passengerUserId: string,
    input: RideMineListQuery,
  ): Promise<RideParticipationForPassengerList> {
    const rows = await this.db.rideParticipation.findMany({
      where: { passengerUserId },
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
    const row = await this.db.rideParticipation.findUnique({
      where: { rideOfferId_passengerUserId: { rideOfferId, passengerUserId } },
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
        select: { ...rideParticipationSelect, attemptNumber: true },
      });
      if (!participation) return null;

      const actorIsDriver = offer.driverUserId === input.actorUserId;
      const actorIsPassenger = participation.passengerUserId === input.actorUserId;
      if (!canActorUpdateParticipation(input.status, actorIsDriver, actorIsPassenger)) return null;

      // A passenger's own journey completion is idempotent: a retry returns the settled seat unchanged.
      if (input.status === "COMPLETED" && participation.status === "COMPLETED") {
        return serializeRideParticipation(participation);
      }

      // Either pickup confirmation means the passenger is on board.
      const boarded =
        participation.driverConfirmedPickupAt !== null ||
        participation.passengerConfirmedPickupAt !== null;
      const underway =
        offer.status === "DEPARTED" && participation.status === "ACCEPTED" && boarded;
      // Ending a journey needs a boarded seat on a departed ride. After departure a boarded passenger ends
      // their journey instead of cancelling it; before departure a seat can still be cancelled, even if
      // pickup was already confirmed. The driver may still remove a seat.
      if (input.status === "COMPLETED" && !underway) return null;
      if (input.status === "CANCELLED" && actorIsPassenger && underway) return null;

      // A driver ending a REQUESTED seat is a rejection, whichever endpoint was used: only a passenger's own
      // cancel, or the driver removing an accepted seat, leaves a seat that may be requested again.
      const targetStatus: RideParticipationStatus =
        input.status === "CANCELLED" && actorIsDriver && participation.status === "REQUESTED"
          ? "REJECTED"
          : input.status;

      assertRideParticipationStatusTransition(participation.status, targetStatus);

      if (input.status === "ACCEPTED") {
        const acceptedSeats = await acceptedSeatCount(tx, input.rideOfferId, participation.id);
        if (acceptedSeats + participation.seatCount > offer.totalSeats) return null;
      }

      const now = new Date();
      const updated = await tx.rideParticipation.update({
        where: { id: participation.id },
        data: participationStatusData(
          targetStatus,
          now,
          targetStatus === "CANCELLED" ? (actorIsDriver ? "DRIVER" : "PASSENGER") : null,
        ),
        select: { ...rideParticipationSelect, attemptNumber: true },
      });

      if (input.status === "ACCEPTED" || input.status === "CANCELLED") {
        await refreshRideOfferCapacityStatus(tx, input.rideOfferId);
      }

      if (participation.status !== updated.status) {
        await enqueueRideNotices(tx, [
          seatNotice(input.rideOfferId, updated, input.actorUserId, offer.driverUserId, now),
        ]);
      }
      return serializeRideParticipation(updated);
    });
  }

  /**
   * Pickup confirmation. Each party writes only its own timestamp: a repeat never overwrites it, and clearing
   * touches only the caller's own side. Allowed only while the accepted participation is live (ACCEPTED on an
   * OPEN, FULL or DEPARTED Offer), under the same Offer lock as acceptance, departure and completion.
   */
  async setPickupConfirmation(input: {
    readonly rideOfferId: string;
    readonly participationId: string;
    readonly actorUserId: string;
    readonly confirmed: boolean;
  }): Promise<RideParticipation | null> {
    return this.db.$transaction(async (tx) => {
      const offer = await lockRideOffer(tx, input.rideOfferId);
      if (!offer) return null;
      const participation = await tx.rideParticipation.findFirst({
        where: { id: input.participationId, rideOfferId: input.rideOfferId },
        select: rideParticipationSelect,
      });
      if (!participation) return null;
      if (
        !isAcceptedParticipationLive({
          participationStatus: participation.status,
          offerStatus: offer.status,
        })
      )
        return null;

      const side =
        offer.driverUserId === input.actorUserId
          ? "driverConfirmedPickupAt"
          : participation.passengerUserId === input.actorUserId
            ? "passengerConfirmedPickupAt"
            : null;
      if (!side) return null;

      const current = participation[side];
      if (input.confirmed ? current !== null : current === null) {
        return serializeRideParticipation(participation);
      }
      const updated = await tx.rideParticipation.update({
        where: { id: participation.id },
        data: { [side]: input.confirmed ? new Date() : null },
        select: rideParticipationSelect,
      });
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
            rideOffer: { select: { driverUserId: true, status: true } },
          },
        },
      },
    });
    if (
      !row ||
      !isAcceptedParticipationLive({
        participationStatus: row.participation.status,
        offerStatus: row.participation.rideOffer.status,
      })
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

  async canUseParticipationCoordination(input: {
    readonly participationId: string;
    readonly viewerUserId: string;
  }): Promise<boolean> {
    const row = await this.db.rideParticipation.findUnique({
      where: { id: input.participationId },
      select: {
        status: true,
        passengerUserId: true,
        rideOffer: { select: { driverUserId: true, status: true } },
      },
    });
    if (
      !row ||
      !isAcceptedParticipationLive({
        participationStatus: row.status,
        offerStatus: row.rideOffer.status,
      })
    ) {
      return false;
    }
    return canViewRideMeetingPoint({
      viewerUserId: input.viewerUserId,
      driverUserId: row.rideOffer.driverUserId,
      acceptedPassengerUserId: row.passengerUserId,
    });
  }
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
    return this.db.$transaction(async (tx) => {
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
    });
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

/** Maps the stored destination columns back to the contract input shape. */
function storedDestination(row: {
  readonly eventId: string | null;
  readonly destinationPlaceId: string | null;
  readonly customDestinationLabel: string | null;
  readonly customDestinationLatitude: Prisma.Decimal | null;
  readonly customDestinationLongitude: Prisma.Decimal | null;
}): RideDestinationInput {
  if (row.eventId !== null) return { type: "EVENT", eventId: row.eventId };
  if (row.destinationPlaceId !== null) return { type: "PLACE", placeId: row.destinationPlaceId };
  return {
    type: "CUSTOM",
    customDestinationLabel: row.customDestinationLabel ?? "",
    latitude: row.customDestinationLatitude?.toNumber() ?? null,
    longitude: row.customDestinationLongitude?.toNumber() ?? null,
  };
}

/** Maps stored pickup or origin provenance back to the contract input shape. */
function storedPickup(row: {
  readonly originPlaceId: string | null;
  readonly originEventId: string | null;
  readonly originLocationLabel: string | null;
  readonly originLatitude: Prisma.Decimal | null;
  readonly originLongitude: Prisma.Decimal | null;
}): RidePickupInput | null {
  if (row.originPlaceId !== null) return { type: "PLACE", placeId: row.originPlaceId };
  if (row.originEventId !== null) return { type: "EVENT", eventId: row.originEventId };
  if (row.originLatitude === null || row.originLongitude === null) return null;
  return {
    label: row.originLocationLabel ?? "",
    latitude: row.originLatitude.toNumber(),
    longitude: row.originLongitude.toNumber(),
  };
}

function rideDestinationData(
  destination: RideOfferCreateInput["destination"] | RideRequestCreateInput["destination"],
): {
  readonly eventId: string | null;
  readonly destinationPlaceId: string | null;
  readonly customDestinationLabel: string | null;
  readonly customDestinationLatitude: number | null;
  readonly customDestinationLongitude: number | null;
} {
  return {
    eventId: destination.type === "EVENT" ? destination.eventId : null,
    destinationPlaceId: destination.type === "PLACE" ? destination.placeId : null,
    customDestinationLabel:
      destination.type === "CUSTOM" ? destination.customDestinationLabel : null,
    customDestinationLatitude:
      destination.type === "CUSTOM" ? (destination.latitude ?? null) : null,
    customDestinationLongitude:
      destination.type === "CUSTOM" ? (destination.longitude ?? null) : null,
  };
}

function offerCompensationData(input: NonNullable<RideOfferCreateInput["compensationTerms"]>): {
  readonly compensationType: "FREE" | "CASH";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
  readonly compensationBasis: "PER_SEAT" | "TOTAL" | null;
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
    compensationBasis: input.basis,
  };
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

function waypointCreateData(waypoints: NonNullable<RideOfferCreateInput["waypoints"]>): Array<{
  readonly sequence: number;
  readonly placeId: string | null;
  readonly areaLabel: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
}> {
  return waypoints.map((waypoint) => ({
    sequence: waypoint.sequence,
    placeId: waypoint.placeId ?? null,
    areaLabel: waypoint.areaLabel,
    latitude: waypoint.latitude ?? null,
    longitude: waypoint.longitude ?? null,
  }));
}

function serializePublicRideOffer(row: PublicRideOfferRow): PublicRideOffer {
  return {
    id: row.id,
    context: row.context,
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
    vehicleYear: row.vehicleYear,
    note: row.note,
    hasVehiclePhoto: row.vehiclePhoto !== null,
    waypoints: row.waypoints.map(serializeRideWaypoint),
    termsVersion: row.termsVersion,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeMineRideOffer(row: MineRideOfferRow, acceptedSeats: number): RideMineOffer {
  return {
    id: row.id,
    context: row.context,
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
    vehicleYear: row.vehicleYear,
    note: row.note,
    hasVehiclePhoto: row.vehiclePhoto !== null,
    waypoints: row.waypoints.map(serializeRideWaypoint),
    termsVersion: row.termsVersion,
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
    matchDayLeg: row.matchDayLeg,
    originPlaceId: row.originPlaceId,
    originEventId: row.originEventId,
    driverUserId: row.driverUserId,
    completedAt: row.completedAt?.toISOString() ?? null,
    endedEarlyAt: row.endedEarlyAt?.toISOString() ?? null,
    participations: row.participations.map(serializeRideParticipation),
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
  return {
    ...serializePublicRideRequest(row),
    href: `/rides?context=${encodeURIComponent(row.context)}`,
  };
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
    cancelReason: row.cancelReason,
    completedAt: row.completedAt?.toISOString() ?? null,
    driverConfirmedPickupAt: row.driverConfirmedPickupAt?.toISOString() ?? null,
    passengerConfirmedPickupAt: row.passengerConfirmedPickupAt?.toISOString() ?? null,
    dropoff: row.dropoffLabel ? { label: row.dropoffLabel } : null,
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
  readonly compensationType: "FREE" | "CASH";
  readonly compensationAmountMinor: number | null;
  readonly compensationCurrency: string | null;
  readonly compensationBasis: "PER_SEAT" | "TOTAL" | null;
}): PublicRideOffer["compensationTerms"] {
  if (row.compensationType === "FREE") return { type: "FREE" };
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

type OfferTermsInput = Pick<
  RideOfferUpdateRecord,
  | "destination"
  | "originLocation"
  | "originAreaLabel"
  | "originPlaceId"
  | "originEventId"
  | "departureAt"
  | "context"
  | "compensationTerms"
  | "vehicleMake"
  | "vehicleModel"
  | "vehicleColor"
  | "vehicleYear"
  | "waypoints"
>;

const coordinateKey = (value: Prisma.Decimal | number | null | undefined): string =>
  value === null || value === undefined ? "" : Number(value).toFixed(7);

/**
 * Whether an update changes the agreed booking terms, and whether that change is one a booked seat is protected
 * from. Only a genuinely different value counts: the edit form resubmits every field, so an unchanged value is
 * not a change. Appending stops after the existing ones changes the terms (the version moves) but does not alter
 * any stop a seat could have agreed to, so it stays allowed. Runs inside the Offer lock.
 */
async function offerTermsChange(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  input: OfferTermsInput,
): Promise<
  | { readonly locked: true; readonly vehicleChanged: boolean }
  | { readonly locked: false; readonly appendFrom: number }
  | null
> {
  const current = await tx.rideOffer.findUniqueOrThrow({
    where: { id: rideOfferId },
    select: {
      context: true,
      eventId: true,
      destinationPlaceId: true,
      customDestinationLabel: true,
      customDestinationLatitude: true,
      customDestinationLongitude: true,
      originAreaLabel: true,
      originLocationLabel: true,
      originLatitude: true,
      originLongitude: true,
      originPlaceId: true,
      originEventId: true,
      departureAt: true,
      compensationType: true,
      compensationAmountMinor: true,
      compensationCurrency: true,
      compensationBasis: true,
      vehicleMake: true,
      vehicleModel: true,
      vehicleColor: true,
      vehicleYear: true,
      waypoints: {
        orderBy: [{ sequence: "asc" }, { id: "asc" }],
        select: {
          sequence: true,
          placeId: true,
          areaLabel: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });
  let locked = false;
  const differs = (changed: boolean) => {
    if (changed) locked = true;
  };

  if (input.destination) {
    const next = rideDestinationData(input.destination);
    differs(
      next.eventId !== current.eventId ||
        next.destinationPlaceId !== current.destinationPlaceId ||
        next.customDestinationLabel !== current.customDestinationLabel ||
        coordinateKey(next.customDestinationLatitude) !==
          coordinateKey(current.customDestinationLatitude) ||
        coordinateKey(next.customDestinationLongitude) !==
          coordinateKey(current.customDestinationLongitude),
    );
  }
  if (input.originLocation !== undefined) {
    differs(
      (input.originLocation?.label ?? null) !== current.originLocationLabel ||
        coordinateKey(input.originLocation?.latitude) !== coordinateKey(current.originLatitude) ||
        coordinateKey(input.originLocation?.longitude) !== coordinateKey(current.originLongitude) ||
        (input.originPlaceId ?? null) !== current.originPlaceId ||
        (input.originEventId ?? null) !== current.originEventId,
    );
  }
  if (input.originAreaLabel !== undefined) {
    differs(input.originAreaLabel !== current.originAreaLabel);
  }
  if (input.departureAt !== undefined) {
    differs(new Date(input.departureAt).getTime() !== current.departureAt.getTime());
  }
  if (input.context !== undefined) differs(input.context !== current.context);
  if (input.compensationTerms !== undefined) {
    const next = offerCompensationData(input.compensationTerms);
    differs(
      next.compensationType !== current.compensationType ||
        next.compensationAmountMinor !== current.compensationAmountMinor ||
        next.compensationCurrency !== current.compensationCurrency ||
        next.compensationBasis !== current.compensationBasis,
    );
  }
  const vehicleChanged = (
    ["vehicleMake", "vehicleModel", "vehicleColor", "vehicleYear"] as const
  ).some((key) => input[key] !== undefined && (input[key] ?? null) !== current[key]);
  differs(vehicleChanged);

  let appended = false;
  if (input.waypoints !== undefined) {
    const stopKey = (stop: {
      sequence: number;
      placeId?: string | null | undefined;
      areaLabel: string;
      latitude?: Prisma.Decimal | number | null | undefined;
      longitude?: Prisma.Decimal | number | null | undefined;
    }) =>
      [
        stop.sequence,
        stop.placeId ?? "",
        stop.areaLabel,
        coordinateKey(stop.latitude),
        coordinateKey(stop.longitude),
      ].join("|");
    const before = current.waypoints.map(stopKey);
    const after = [...input.waypoints]
      .sort((left, right) => left.sequence - right.sequence)
      .map(stopKey);
    const unchanged = before.length === after.length && before.every((key, i) => key === after[i]);
    const onlyAppended =
      after.length > before.length && before.every((key, index) => key === after[index]);
    if (onlyAppended) appended = true;
    else differs(!unchanged);
  }
  if (locked) return { locked: true, vehicleChanged };
  if (appended) return { locked: false, appendFrom: current.waypoints.length };
  return null;
}

/** The agreed drop-off for a new seat, validated against the version the passenger saw. Runs inside the Offer lock. */
async function agreeDropoff(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
  input: RideParticipationRequestInput,
): Promise<AgreedDropoff & { readonly termsVersion: number }> {
  const offer = await tx.rideOffer.findUniqueOrThrow({
    where: { id: rideOfferId },
    select: { termsVersion: true },
  });
  if (offer.termsVersion !== input.termsVersion) {
    throw new RideError(
      "RIDE_OFFER_TERMS_CHANGED",
      "This Ride changed after you opened it. Review the updated details and request again.",
    );
  }
  if (input.dropoffSequence === undefined) {
    const destination = await readOfferDestinationDropoff(tx, rideOfferId);
    if (!destination) {
      throw new RideError("RIDE_OFFER_NOT_FOUND", "Ride offer not found");
    }
    return { ...destination, termsVersion: offer.termsVersion };
  }
  const stop = (await readOfferStops(tx, rideOfferId)).find(
    (candidate) => candidate.sequence === input.dropoffSequence,
  );
  if (!stop) {
    throw new RideError("RIDE_DROPOFF_INVALID", "That stop is not on this Ride");
  }
  return {
    label: stop.areaLabel,
    latitude: stop.latitude,
    longitude: stop.longitude,
    placeId: stop.placeId,
    termsVersion: offer.termsVersion,
  };
}

function dropoffWriteData(dropoff: AgreedDropoff | null) {
  return {
    dropoffLabel: dropoff?.label ?? null,
    dropoffLatitude: dropoff?.latitude ?? null,
    dropoffLongitude: dropoff?.longitude ?? null,
    dropoffPlaceId: dropoff?.placeId ?? null,
  };
}

async function lockRideOffer(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
): Promise<{
  readonly id: string;
  readonly driverUserId: string;
  readonly status: RideOfferStatus;
  readonly totalSeats: number;
  readonly departureAt: Date;
  readonly departedAt: Date | null;
} | null> {
  const rows = await tx.$queryRaw<
    Array<{
      id: string;
      driverUserId: string;
      status: RideOfferStatus;
      totalSeats: number;
      departureAt: Date;
      departedAt: Date | null;
    }>
  >(
    Prisma.sql`SELECT id, "driverUserId" AS "driverUserId", status, "totalSeats" AS "totalSeats", "departureAt" AS "departureAt", "departedAt" AS "departedAt" FROM "RideOffer" WHERE id = ${rideOfferId} FOR UPDATE`,
  );

  return rows[0] ?? null;
}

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
  if (status === "ACCEPTED" || status === "REJECTED") return actorIsDriver;

  // A boarded passenger ends their own journey; the driver completes seats only by ending the ride.
  if (status === "COMPLETED") return actorIsPassenger;

  if (status === "CANCELLED") return actorIsDriver || actorIsPassenger;

  return false;
}

function participationStatusData(
  status: RideParticipationStatus,
  now: Date,
  cancelReason: RideParticipationCancelReason | null = null,
) {
  if (status === "ACCEPTED") {
    return { status, respondedAt: now, cancelledAt: null, cancelReason: null, completedAt: null };
  }

  if (status === "REJECTED") return { status, respondedAt: now };

  if (status === "CANCELLED") return { status, cancelledAt: now, cancelReason };

  if (status === "COMPLETED") return { status, completedAt: now };

  return { status };
}

type ResolvedRideRequestAudience = {
  readonly scope: "GLOBAL" | "COMMUNITY";
  readonly communityIds: readonly string[];
  readonly athletesCommunityIds: readonly string[];
};

async function requireSelectedCommunities(
  tx: Prisma.TransactionClient,
  userId: string,
  targets: RideCommunityTargets,
) {
  const communityIds = [...new Set(targets.communityIds)].sort();
  const athletesCommunityIds = [...new Set(targets.athletesCommunityIds)].sort();
  const [memberships, athleteMemberships] = await Promise.all([
    communityIds.length ? activeMembershipCommunities(tx, userId) : [],
    athletesCommunityIds.length ? activeAthletesCommunities(tx, userId) : [],
  ]);
  if (
    communityIds.some((id) => !memberships.some((target) => target.id === id)) ||
    athletesCommunityIds.some((id) => !athleteMemberships.some((target) => target.id === id))
  ) {
    throw new RideError(
      "RIDE_REQUEST_COMMUNITY_TARGET_FORBIDDEN",
      "Community target is not available for this Ride",
    );
  }
  return { communityIds, athletesCommunityIds };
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
