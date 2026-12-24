import { Prisma } from "@hooma/database";
import type { RideMineOffer, RideOfferCreateInput } from "@hooma/contracts/rides";
import type { RideOfferForOwnerRecord } from "../application/ride-offer.repository.js";
import {
  ownerDestinationLocation,
  privateLocationFromRow,
} from "../../shared/infrastructure/ride-endpoint-rows.js";
import {
  rideParticipationSelect,
  serializeRideParticipation,
} from "../../shared/infrastructure/ride-seat-rows.js";
import {
  publicRideOfferSelect,
  rideDestinationSummary,
  serializeOfferCompensation,
  serializePublicRideOffer,
  serializeRideWaypoint,
  type MineRideOfferRow,
} from "./ride-offer-public.js";

/** What only the Offer's own driver reads, private points included. */
export const ownerRideOfferSelect = Prisma.validator<Prisma.RideOfferSelect>()({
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
    select: rideParticipationSelect,
  },
});

type OwnerRideOfferRow = Prisma.RideOfferGetPayload<{
  select: typeof ownerRideOfferSelect;
}>;
export function waypointCreateData(
  waypoints: NonNullable<RideOfferCreateInput["waypoints"]>,
): Array<{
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

export function serializeMineRideOffer(
  row: MineRideOfferRow,
  acceptedSeats: number,
): RideMineOffer {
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

export function serializeOwnerRideOffer(row: OwnerRideOfferRow): RideOfferForOwnerRecord {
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
