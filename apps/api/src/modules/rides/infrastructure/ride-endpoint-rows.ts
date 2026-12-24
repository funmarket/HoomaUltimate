import type { Prisma } from "@hooma/database";
import type {
  RideOfferCreateInput,
  RideRequestCreateInput,
  RideDestinationInput,
  RidePickupInput,
} from "@hooma/contracts/rides";

/** Maps the stored destination columns back to the contract input shape. */
export function storedDestination(row: {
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
export function storedPickup(row: {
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

export function rideDestinationData(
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

export function privateLocationFromRow(
  label: string | null,
  latitude: Prisma.Decimal | null,
  longitude: Prisma.Decimal | null,
) {
  if (!label || latitude === null || longitude === null) return null;
  return { label, latitude: latitude.toNumber(), longitude: longitude.toNumber() };
}

export function ownerDestinationLocation(row: {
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
