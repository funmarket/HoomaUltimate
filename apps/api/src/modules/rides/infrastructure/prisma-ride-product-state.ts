import type { Prisma } from "@hooma/database";
import {
  legacyRideIdentitySchema,
  rideV2TripInputSchema,
  type RideV2TripInput,
} from "@hooma/contracts/ride-products";
import type { RideDestinationInput } from "@hooma/contracts/rides";

export const rideProductStateSelect = {
  id: true,
  context: true,
  productId: true,
  matchEventId: true,
  destinationPlaceId: true,
  customDestinationLabel: true,
  customDestinationLatitude: true,
  customDestinationLongitude: true,
  compensationType: true,
  compensationAmountMinor: true,
  compensationBasis: true,
  compensationCurrency: true,
} as const satisfies Prisma.RideOfferSelect & Prisma.RideRequestSelect;

type ProductRow = Prisma.RideOfferGetPayload<{ select: typeof rideProductStateSelect }>;

export function readRideProductState(row: ProductRow, actor: RideV2TripInput["actor"]) {
  if (row.productId === null) {
    return legacyRideIdentitySchema.parse({ id: row.id, context: row.context });
  }

  const destination = row.destinationPlaceId
    ? { type: "PLACE", placeId: row.destinationPlaceId }
    : {
        type: "CUSTOM",
        customDestinationLabel: row.customDestinationLabel,
        latitude: row.customDestinationLatitude?.toNumber() ?? null,
        longitude: row.customDestinationLongitude?.toNumber() ?? null,
      };
  const compensationTerms =
    row.compensationType === "FREE"
      ? { type: "FREE" }
      : {
          type: row.compensationType,
          amountMinor: row.compensationAmountMinor,
          currency: row.compensationCurrency,
          ...(actor === "OFFER" ? { basis: row.compensationBasis } : {}),
        };
  const trip = rideV2TripInputSchema.parse({
    productId: row.productId,
    actor,
    destination,
    matchEventId: row.matchEventId,
    compensationTerms,
  });
  return { kind: "V2" as const, id: row.id, trip };
}

export function rideDestinationData(destination: RideDestinationInput) {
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

export function rideCompensationData(terms: RideV2TripInput["compensationTerms"]) {
  return {
    compensationType: terms.type,
    compensationAmountMinor: terms.type === "FREE" ? null : terms.amountMinor,
    compensationCurrency: terms.type === "FREE" ? null : terms.currency,
    compensationBasis: "basis" in terms ? terms.basis : null,
  };
}

/** Shared write shape. Identity is only passed during insert, never during an update. */
export function rideV2MutableProductData(trip: RideV2TripInput) {
  return {
    matchEventId: trip.matchEventId ?? null,
    ...rideDestinationData(trip.destination),
    ...rideCompensationData(trip.compensationTerms),
  };
}
