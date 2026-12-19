import {
  ownerDestinationLocation,
  privateLocationFromRow,
  rideDestinationData,
  storedDestination,
  storedPickup,
} from "./ride-endpoint-rows.js";
import {
  publicRideOfferSelect,
  rideDestinationSummary,
  serializeOfferCompensation,
  serializePublicRideOffer,
  serializeRideWaypoint,
  mineRideOfferSelect,
  type MineRideOfferRow,
} from "./ride-offer-public.js";
import { serializeRideParticipation } from "./prisma-ride-participation.repository.js";
import {
  acceptedSeatCount,
  lockRideOffer,
  participationStatusData,
  refreshRideOfferCapacityStatus,
} from "./ride-offer-capacity.js";
import { enqueueRideNotices, seatNotice } from "./ride-lifecycle-outbox.js";
import { Prisma, type PrismaClient } from "@hooma/database";
import type {
  PublicRideOffer,
  PublicRideOfferList,
  RideMineListQuery,
  RideMineOffer,
  RideMineOfferList,
  RideOfferCreateInput,
  RideOfferStatus,
  RideStop,
  RideCommunityBoardOffer,
  RideCommunityKind,
  RideCommunityTargets,
} from "@hooma/contracts/rides";
import type {
  RideOfferCreateRecord,
  RideOfferJourneyState,
  RideOfferListInput,
  RideOfferForOwnerRecord,
  RideOfferRepository,
  RideOfferUpdateRecord,
} from "../application/ride-offer.repository.js";
import { assertRideOfferStatusTransition } from "../domain/ride-policy.js";
import { RideError } from "../domain/ride-error.js";
import { requireSelectedCommunities } from "./ride-community-audience.js";
import { readOfferStops } from "./ride-agreed-dropoff.js";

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

type OwnerRideOfferRow = Prisma.RideOfferGetPayload<{
  select: typeof ownerRideOfferSelect;
}>;
export class PrismaRideOfferRepository implements RideOfferRepository {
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
