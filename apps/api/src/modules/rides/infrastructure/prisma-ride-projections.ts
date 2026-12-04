import { Prisma } from "@hooma/database";
import { cashCurrencySchema } from "@hooma/contracts/money";
import {
  legacyRideIdentitySchema,
  rideProductIdSchema,
  rideV2OfferTermsSchema,
  rideV2RequestTermsSchema,
  type PublicRideV2Offer,
  type PublicRideV2Request,
  type OwnerRideV2Offer,
  type OwnerRideV2Request,
  type MineRideV2Offer,
} from "@hooma/contracts/ride-products";
import type {
  PublicRideOffer,
  PublicRideRequest,
  RideDestinationSummary,
  RideMineOffer,
  RideMeetingPoint,
  RideParticipation,
  RideParticipationForPassenger,
  RideRequestCommunityFeedItem,
  RideRequestForOwner,
  RideWaypoint,
} from "@hooma/contracts/rides";
import type { RideOfferForOwnerRecord } from "../application/ride-offer.repository.js";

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

export const ownerRideOfferSelect = Prisma.validator<Prisma.RideOfferSelect>()({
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
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
  audienceScope: true,
  destinationEvent: { select: { id: true, title: true, startsAt: true } },
  destinationPlace: { select: { id: true, name: true, city: true, houma: true } },
});

export const ownerRideRequestSelect = Prisma.validator<Prisma.RideRequestSelect>()({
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

export const rideParticipationSelect = Prisma.validator<Prisma.RideParticipationSelect>()({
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

export const rideParticipationWithOfferSelect = Prisma.validator<Prisma.RideParticipationSelect>()({
  ...rideParticipationSelect,
  rideOffer: { select: publicRideOfferSelect },
});

export const rideMeetingPointSelect = Prisma.validator<Prisma.RideMeetingPointSelect>()({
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

function publicOfferFields(row: PublicRideOfferRow) {
  return {
    id: row.id,
    status: row.status,
    originAreaLabel: row.originAreaLabel,
    departureAt: row.departureAt.toISOString(),
    totalSeats: row.totalSeats,
    availableSeats: availableSeats(row.totalSeats, row.participations),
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

export function serializePublicRideOffer(row: PublicRideOfferRow): PublicRideOffer {
  return {
    ...publicOfferFields(row),
    context: legacyRideIdentitySchema.parse({ id: row.id, context: row.context }).context,
    destination: rideDestinationSummary(row),
    compensationTerms: serializeOfferCompensation(row),
  };
}

export function serializePublicV2Offer(
  row: PublicRideOfferRow & { productId: unknown },
): PublicRideV2Offer {
  return {
    ...publicOfferFields(row),
    kind: "V2",
    productId: rideProductIdSchema.parse(row.productId),
    destination: rideDestinationSummary(row),
    compensationTerms: rideV2OfferTermsSchema.parse(compensationProjection(row)),
  };
}

export function serializeMineV2Offer(
  row: MineRideOfferRow & { productId: unknown },
  acceptedSeats: number,
): MineRideV2Offer {
  return {
    ...publicOfferFields({ ...row, participations: [{ seatCount: acceptedSeats }] }),
    kind: "V2",
    productId: rideProductIdSchema.parse(row.productId),
    destination: rideDestinationSummary(row),
    compensationTerms: rideV2OfferTermsSchema.parse(compensationProjection(row)),
    participationCount: row._count.participations,
  };
}

export function serializeOwnerV2Offer(
  row: OwnerRideOfferRow & { productId: unknown; matchEventId: string | null },
): OwnerRideV2Offer {
  return {
    ...serializePublicV2Offer(row),
    ...ownerOfferFields(row),
    participations: row.participations.map((item) => ({
      ...serializeRideParticipation(item),
      passenger: null,
    })),
    matchEventId: row.matchEventId,
  };
}

export function serializeMineRideOffer(
  row: MineRideOfferRow,
  acceptedSeats: number,
): RideMineOffer {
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

export function serializeOwnerRideOffer(row: OwnerRideOfferRow): RideOfferForOwnerRecord {
  return { ...serializePublicRideOffer(row), ...ownerOfferFields(row) };
}

function ownerOfferFields(row: OwnerRideOfferRow) {
  return {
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

function publicRequestFields(row: PublicRideRequestRow) {
  return {
    id: row.id,
    status: row.status,
    pickupAreaLabel: row.pickupAreaLabel,
    desiredDepartureAt: row.desiredDepartureAt.toISOString(),
    passengerCount: row.passengerCount,
    note: row.note,
    expiresAt: row.expiresAt.toISOString(),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializePublicRideRequest(row: PublicRideRequestRow): PublicRideRequest {
  return {
    ...publicRequestFields(row),
    context: legacyRideIdentitySchema.parse({ id: row.id, context: row.context }).context,
    destination: rideDestinationSummary(row),
    compensationTerms: serializeRequestCompensation(row),
  };
}

export function serializePublicV2Request(
  row: PublicRideRequestRow & { productId: unknown },
): PublicRideV2Request {
  return {
    ...publicRequestFields(row),
    kind: "V2",
    productId: rideProductIdSchema.parse(row.productId),
    destination: rideDestinationSummary(row),
    compensationTerms: rideV2RequestTermsSchema.parse(compensationProjection(row)),
  };
}

export function serializeOwnerV2Request(
  row: OwnerRideRequestRow & { productId: unknown; matchEventId: string | null },
): OwnerRideV2Request {
  return {
    ...serializePublicV2Request(row),
    ...ownerRequestFields(row),
    matchEventId: row.matchEventId,
  };
}

export function serializeOwnerRideRequest(row: OwnerRideRequestRow): RideRequestForOwner {
  return { ...serializePublicRideRequest(row), ...ownerRequestFields(row) };
}

function ownerRequestFields(row: OwnerRideRequestRow) {
  return {
    customDestinationLocation: ownerDestinationLocation(row),
    pickupLocation: privateLocationFromRow(
      row.pickupLocationLabel,
      row.pickupLatitude,
      row.pickupLongitude,
    ),
    requesterUserId: row.requesterUserId,
    audience:
      row.audienceScope === "GLOBAL"
        ? { scope: "GLOBAL" as const }
        : {
            scope: "COMMUNITY" as const,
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

export function privateLocationFromRow(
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

export function serializeCommunityRideRequest(
  row: PublicRideRequestRow,
): RideRequestCommunityFeedItem {
  const request = serializePublicRideRequest(row);
  return { ...request, href: `/rides?context=${encodeURIComponent(request.context)}` };
}

export function serializeRideParticipation(row: RideParticipationRow): RideParticipation {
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

export function serializeRideParticipationForPassenger(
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

export function serializeRideMeetingPoint(row: RideMeetingPointRow): RideMeetingPoint {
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
  row: Pick<
    PublicRideOfferRow,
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

function compensationProjection(
  row: Pick<
    PublicRideOfferRow,
    "compensationType" | "compensationAmountMinor" | "compensationCurrency" | "compensationBasis"
  >,
) {
  if (row.compensationType === "FREE") return { type: "FREE" };
  return {
    type: row.compensationType,
    amountMinor: row.compensationAmountMinor,
    currency: row.compensationCurrency,
    ...(row.compensationBasis ? { basis: row.compensationBasis } : {}),
  };
}
