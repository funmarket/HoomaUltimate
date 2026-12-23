import type { DiscoveryNowItem } from "@hooma/contracts/discovery";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";

type Card = Pick<
  DiscoveryNowItem,
  "sourceDomain" | "activityType" | "sourceId" | "href" | "title"
> &
  Partial<
    Omit<DiscoveryNowItem, "id" | "sourceDomain" | "activityType" | "sourceId" | "href" | "title">
  >;

export const HOME_NOW_SOURCE_LIMIT = 30;

export function homeNowCard(card: Card): DiscoveryNowItem {
  return {
    id: `${card.activityType}:${card.sourceId}`,
    summary: null,
    sourceLabel: card.sourceDomain,
    urgency: card.startsAt ? "UPCOMING" : "ACTIVE",
    startsAt: null,
    endsAt: null,
    occurredAt: null,
    context: homeNowArea(),
    ...card,
  };
}

export function homeNowArea(area?: { city: string | null; houma: string | null }) {
  return {
    communityId: null,
    communityName: null,
    city: area?.city ?? null,
    houma: area?.houma ?? null,
  };
}

export function publicPlacePoint(place: {
  latitude: number | null;
  longitude: number | null;
}): GeographicCoordinates | null {
  const point = { latitude: place.latitude, longitude: place.longitude };
  return isGeographicCoordinates(point) ? point : null;
}

export function liveUntil(cutoff: string | null | undefined, now: Date): boolean {
  return cutoff == null || Date.parse(cutoff) > now.getTime();
}

// Use Ride's existing audience-safe photo endpoint, never the stored object key.
export function homeRideOfferCover(offerId: string, hasPhoto?: boolean) {
  return hasPhoto
    ? { coverUrl: `/api/public/v1/rides/offers/${encodeURIComponent(offerId)}/photo` }
    : {};
}
