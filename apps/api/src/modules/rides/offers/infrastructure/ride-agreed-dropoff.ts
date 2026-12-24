import type { Prisma } from "@hooma/database";
import type { RideStop } from "@hooma/contracts/rides";
import {
  hasPrivateVenue,
  isEligibleDestinationPlace,
  isPublicDestinationEvent,
  publicMapLocation,
} from "../../shared/infrastructure/ride-destination-map-location.js";

/**
 * Ride-owned reads behind the agreed drop-off: an Offer's declared stops with their points, and the point a seat
 * is dropped at when no stop was chosen (the Offer destination). Both run on the caller's transaction so a seat
 * request sees one consistent snapshot under the Offer lock.
 */

export type AgreedDropoff = {
  readonly label: string;
  readonly latitude: number | null;
  readonly longitude: number | null;
  readonly placeId: string | null;
};

const placePoint = {
  name: true,
  latitude: true,
  longitude: true,
  moderationStatus: true,
  archivedAt: true,
} as const;

/** The Offer's stops in order. A Place stop takes the Place's point when it is publicly eligible; a custom stop its own. */
export async function readOfferStops(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
): Promise<RideStop[]> {
  const rows = await tx.rideOfferWaypoint.findMany({
    where: { rideOfferId },
    orderBy: [{ sequence: "asc" }, { id: "asc" }],
    select: {
      sequence: true,
      placeId: true,
      areaLabel: true,
      latitude: true,
      longitude: true,
      place: { select: placePoint },
    },
  });
  return rows.map((row) => {
    const point = row.placeId
      ? isEligibleDestinationPlace(row.place)
        ? publicMapLocation(row.areaLabel, row.place)
        : null
      : publicMapLocation(row.areaLabel, { latitude: row.latitude, longitude: row.longitude });
    return {
      sequence: row.sequence,
      placeId: row.placeId,
      areaLabel: row.areaLabel,
      latitude: point?.latitude ?? null,
      longitude: point?.longitude ?? null,
    };
  });
}

/** The Offer destination as an agreed drop-off. The point is null when it is not publicly resolvable. */
export async function readOfferDestinationDropoff(
  tx: Prisma.TransactionClient,
  rideOfferId: string,
): Promise<AgreedDropoff | null> {
  const offer = await tx.rideOffer.findUnique({
    where: { id: rideOfferId },
    select: {
      destinationPlaceId: true,
      customDestinationLabel: true,
      customDestinationLatitude: true,
      customDestinationLongitude: true,
      destinationPlace: { select: placePoint },
      destinationEvent: {
        select: {
          title: true,
          status: true,
          playDetails: { select: { visibility: true } },
          place: { select: { id: true, ...placePoint } },
        },
      },
    },
  });
  if (!offer) return null;
  if (offer.customDestinationLabel !== null) {
    const point = publicMapLocation(offer.customDestinationLabel, {
      latitude: offer.customDestinationLatitude,
      longitude: offer.customDestinationLongitude,
    });
    return {
      label: offer.customDestinationLabel,
      latitude: point?.latitude ?? null,
      longitude: point?.longitude ?? null,
      placeId: null,
    };
  }
  const event = offer.destinationEvent;
  if (event) {
    const visible = isPublicDestinationEvent(event.status) && !hasPrivateVenue(event);
    const point =
      visible && isEligibleDestinationPlace(event.place)
        ? publicMapLocation(event.title, event.place)
        : null;
    return {
      label: event.title,
      latitude: point?.latitude ?? null,
      longitude: point?.longitude ?? null,
      placeId: point ? (event.place?.id ?? null) : null,
    };
  }
  const place = offer.destinationPlace;
  if (!place) return null;
  const point = isEligibleDestinationPlace(place) ? publicMapLocation(place.name, place) : null;
  return {
    label: place.name,
    latitude: point?.latitude ?? null,
    longitude: point?.longitude ?? null,
    placeId: offer.destinationPlaceId,
  };
}
