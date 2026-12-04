import type {
  PublicRideV2Offer,
  PublicRideV2Request,
  RideProductId,
} from "@hooma/contracts/ride-products";
import type { PublicRideOffer, PublicRideRequest } from "@hooma/contracts/rides";
import type { createRideApi } from "./api";
import { rideProductQueryKeys } from "./ride-product-api";
import { destinationLabel } from "./ride-view-model";

export type RideActivitySide = "offers" | "requests";
export type RideActivityItem = {
  id: string;
  href: string;
  destination: string;
  area: string;
  time: string;
  expires: string;
  seats: number;
  product?: RideProductId;
  photoUrl?: string;
  terms: PublicRideV2Offer["compensationTerms"] | PublicRideV2Request["compensationTerms"];
};
type Cursor = { product: string | null; legacy: string | null };
export type RideActivityPage = { items: RideActivityItem[]; cursor: Cursor };
export type RideActivityInput = { side: RideActivitySide; limit: number; product?: RideProductId };

export function rideActivityKey(input: RideActivityInput) {
  return JSON.stringify(
    rideProductQueryKeys.public(input.side, {
      limit: input.limit,
      ...(input.product ? { product: input.product } : {}),
    }),
  );
}

function productFields(
  side: RideActivitySide,
  ride: PublicRideOffer | PublicRideRequest | PublicRideV2Offer | PublicRideV2Request,
) {
  const route = `/rides/${side}/${encodeURIComponent(ride.id)}`;
  return "productId" in ride
    ? { href: `${route}?version=v2`, product: ride.productId }
    : { href: route };
}

export function activityOffer(
  offer: PublicRideOffer | PublicRideV2Offer,
  photo: (id: string) => string,
): RideActivityItem {
  return {
    ...productFields("offers", offer),
    id: offer.id,
    destination: destinationLabel(offer.destination),
    area: offer.originAreaLabel,
    time: offer.departureAt,
    expires: offer.departureAt,
    seats: offer.availableSeats,
    terms: offer.compensationTerms,
    ...(offer.hasVehiclePhoto ? { photoUrl: photo(offer.id) } : {}),
  };
}

export function activityRequest(ride: PublicRideRequest | PublicRideV2Request): RideActivityItem {
  return {
    ...productFields("requests", ride),
    id: ride.id,
    destination: destinationLabel(ride.destination),
    area: ride.pickupAreaLabel,
    time: ride.desiredDepartureAt,
    expires: ride.expiresAt,
    seats: ride.passengerCount,
    terms: ride.compensationTerms,
  };
}

export async function loadRideActivity(
  api: ReturnType<typeof createRideApi>,
  input: RideActivityInput,
  cursor?: Cursor,
): Promise<RideActivityPage> {
  const query = { limit: input.limit, ...(input.product ? { product: input.product } : {}) };
  const productQuery = { ...query, ...(cursor?.product ? { cursor: cursor.product } : {}) };
  const legacyQuery = { limit: input.limit, ...(cursor?.legacy ? { cursor: cursor.legacy } : {}) };
  const legacyEnabled = !input.product && cursor?.legacy !== null;
  const productEnabled = cursor?.product !== null;
  if (input.side === "offers") {
    const [product, legacy] = await Promise.all([
      productEnabled ? api.products.listOffers(productQuery) : null,
      legacyEnabled ? api.listOffers(legacyQuery) : null,
    ]);
    return {
      items: [...(product?.items ?? []), ...(legacy?.items ?? [])].map((offer) =>
        activityOffer(offer, api.offerPhotoUrl),
      ),
      cursor: { product: product?.nextCursor ?? null, legacy: legacy?.nextCursor ?? null },
    };
  }
  const [product, legacy] = await Promise.all([
    productEnabled ? api.products.listRequests(productQuery) : null,
    legacyEnabled ? api.listRequests(legacyQuery) : null,
  ]);
  return {
    items: [...(product?.items ?? []), ...(legacy?.items ?? [])].map(activityRequest),
    cursor: { product: product?.nextCursor ?? null, legacy: legacy?.nextCursor ?? null },
  };
}

export function mergeRideActivity(
  previous: RideActivityItem[],
  next: RideActivityItem[],
  now = Date.now(),
) {
  const unique = new Map([...previous, ...next].map((item) => [item.href, item]));
  return [...unique.values()]
    .filter((item) => Date.parse(item.expires) > now)
    .sort((a, b) => a.time.localeCompare(b.time) || a.href.localeCompare(b.href));
}
