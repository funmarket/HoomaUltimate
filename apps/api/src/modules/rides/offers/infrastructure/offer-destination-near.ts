import type { Prisma } from "@hooma/database";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";

/** Far enough to find a neighbour's drop-off, close enough to walk from. */
const NEAR_KM = 2;
const KM_PER_DEGREE = 111.32;

/**
 * Offers whose public destination lies in the square around a point. It follows the public map rule of
 * ride-destination-map-location: an approved Place, the approved venue of a public event, or a custom
 * destination. A private venue or an exact stop is never matched, so a search cannot reveal one.
 */
export function offerDestinationNear({
  latitude,
  longitude,
}: GeographicCoordinates): Prisma.RideOfferWhereInput {
  const north = NEAR_KM / KM_PER_DEGREE;
  const east = north / Math.max(Math.cos((latitude * Math.PI) / 180), 0.01);
  const latitudes = { gte: latitude - north, lte: latitude + north };
  const longitudes = { gte: longitude - east, lte: longitude + east };
  const place: Prisma.PlaceWhereInput = {
    moderationStatus: "APPROVED",
    archivedAt: null,
    latitude: latitudes,
    longitude: longitudes,
  };
  return {
    OR: [
      { customDestinationLatitude: latitudes, customDestinationLongitude: longitudes },
      { destinationPlace: place },
      {
        destinationEvent: {
          status: { in: ["PUBLISHED", "COMPLETED"] },
          NOT: { playDetails: { visibility: "PRIVATE" } },
          place,
        },
      },
    ],
  };
}
