import { Prisma } from "@hooma/database";
import { cashCurrencySchema } from "@hooma/contracts/money";
import type { PublicRideOffer, RideDestinationSummary, RideWaypoint } from "@hooma/contracts/rides";

export const publicRideOfferSelect = Prisma.validator<Prisma.RideOfferSelect>()({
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

export type PublicRideOfferRow = Prisma.RideOfferGetPayload<{
  select: typeof publicRideOfferSelect;
}>;

export function serializePublicRideOffer(row: PublicRideOfferRow): PublicRideOffer {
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

export function rideDestinationSummary(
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

export function availableSeats(
  totalSeats: number,
  participations: readonly { readonly seatCount: number }[],
): number {
  const acceptedSeats = participations.reduce(
    (sum, participation) => sum + participation.seatCount,
    0,
  );
  return Math.max(totalSeats - acceptedSeats, 0);
}

export function serializeOfferCompensation(row: {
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

export function serializeRideWaypoint(row: RideWaypoint): RideWaypoint {
  return {
    id: row.id,
    sequence: row.sequence,
    placeId: row.placeId,
    areaLabel: row.areaLabel,
  };
}

export const mineRideOfferSelect = Prisma.validator<Prisma.RideOfferSelect>()({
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

export type MineRideOfferRow = Prisma.RideOfferGetPayload<{
  select: typeof mineRideOfferSelect;
}>;
