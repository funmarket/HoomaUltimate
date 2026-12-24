import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { PublicPlaceSummary } from "@hooma/contracts/places";

type Coordinates = Pick<PublicPlaceSummary, "latitude" | "longitude">;
type PlaceAddress = Coordinates & Pick<PublicPlaceSummary, "address" | "city" | "houma">;

export function hasMapCoordinates(
  place: Coordinates,
): place is { latitude: number; longitude: number } {
  return isGeographicCoordinates(place);
}

export function openStreetMapHref(place: PlaceAddress): string {
  if (hasMapCoordinates(place)) {
    const { latitude, longitude } = place;
    return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
  }
  const query = [place.address, place.houma, place.city].filter(Boolean).join(", ");
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`;
}

/** OpenStreetMap link for a directions venue (saved coordinates and address). */
export function venueOpenStreetMapHref(venue: {
  readonly coordinates: { readonly latitude: number; readonly longitude: number };
  readonly address: string;
}): string {
  return openStreetMapHref({
    ...venue.coordinates,
    address: venue.address,
    city: null,
    houma: null,
  });
}
