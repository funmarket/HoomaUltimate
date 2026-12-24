import { Prisma } from "@hooma/database";
import type { PublicRideMapLocation } from "@hooma/contracts/rides";

/**
 * Ride-owned public destination map projection. One rule decides which destination point is
 * public: an eligible Event or HOOMA Place point, or a custom destination the owner chose and
 * published as the Ride's destination. Pickup, origin and every other private point are never
 * part of this projection; they have their own owner/participant-authorized reads.
 */

const eligiblePlacePoint = {
  name: true,
  latitude: true,
  longitude: true,
  moderationStatus: true,
  archivedAt: true,
} as const;

/** Extra columns a single Request read needs to project its public destination point. */
export const rideRequestDestinationMapSelect = Prisma.validator<Prisma.RideRequestSelect>()({
  customDestinationLatitude: true,
  customDestinationLongitude: true,
  destinationPlace: {
    select: { id: true, city: true, houma: true, ...eligiblePlacePoint },
  },
  destinationEvent: {
    select: {
      id: true,
      title: true,
      startsAt: true,
      status: true,
      playDetails: { select: { visibility: true } },
      place: { select: eligiblePlacePoint },
    },
  },
});

type Decimalish = { toNumber(): number } | number | null;

export interface RideRequestDestinationMapRow {
  readonly eventId: string | null;
  readonly destinationPlaceId: string | null;
  readonly customDestinationLabel: string | null;
  readonly customDestinationLatitude: Decimalish;
  readonly customDestinationLongitude: Decimalish;
  readonly destinationPlace: PlacePoint | null;
  readonly destinationEvent: {
    readonly title: string;
    readonly status: string;
    readonly playDetails?: { readonly visibility: string } | null;
    readonly place: PlacePoint | null;
  } | null;
}

interface PlacePoint {
  readonly name: string;
  readonly latitude: Decimalish;
  readonly longitude: Decimalish;
  readonly moderationStatus: string;
  readonly archivedAt: Date | null;
}

/** The authorized public destination point of a Request, or null. Never invents a coordinate. */
export function rideRequestDestinationMapLocation(
  row: RideRequestDestinationMapRow,
): PublicRideMapLocation | null {
  if (row.eventId) {
    const event = row.destinationEvent;
    if (!event || !isPublicDestinationEvent(event.status)) return null;
    if (hasPrivateVenue(event)) return null;
    return isEligibleDestinationPlace(event.place)
      ? publicMapLocation(event.title, event.place)
      : null;
  }
  if (row.destinationPlaceId) {
    const place = row.destinationPlace;
    return isEligibleDestinationPlace(place) ? publicMapLocation(place.name, place) : null;
  }
  if (!row.customDestinationLabel) return null;
  return publicMapLocation(row.customDestinationLabel, {
    latitude: row.customDestinationLatitude,
    longitude: row.customDestinationLongitude,
  });
}

/** Shared by the Offer and Request destination reads: Event states whose venue is public. */
export function isPublicDestinationEvent(status: string): boolean {
  return status === "PUBLISHED" || status === "COMPLETED";
}

/**
 * Shared by the Offer and Request destination reads. A private Play event's venue is not public:
 * the Events domain shows it only to its organisers and members, so a public destination map never
 * projects it (nor any text derived from it) to other viewers.
 */
export function hasPrivateVenue(event: {
  readonly playDetails?: { readonly visibility: string } | null;
}): boolean {
  return event.playDetails?.visibility === "PRIVATE";
}

/** Shared by the Offer and Request destination reads: the canonical Place visibility rule. */
export function isEligibleDestinationPlace<
  T extends { readonly moderationStatus: string; readonly archivedAt: Date | null },
>(place: T | null | undefined): place is T {
  return place != null && place.moderationStatus === "APPROVED" && place.archivedAt === null;
}

/** A labelled point only when both coordinates are present and valid. */
export function publicMapLocation(
  label: string,
  point: { readonly latitude: Decimalish; readonly longitude: Decimalish } | null,
): PublicRideMapLocation | null {
  if (!point || point.latitude === null || point.longitude === null) return null;
  const latitude = typeof point.latitude === "number" ? point.latitude : point.latitude.toNumber();
  const longitude =
    typeof point.longitude === "number" ? point.longitude : point.longitude.toNumber();
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    latitude < -90 ||
    latitude > 90 ||
    longitude < -180 ||
    longitude > 180
  ) {
    return null;
  }
  return { label, latitude, longitude };
}
