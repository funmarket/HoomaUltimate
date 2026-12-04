import type { PublicPlaceSummary } from "@hooma/contracts/places";

type Coordinates = Pick<PublicPlaceSummary, "latitude" | "longitude">;
type PlaceAddress = Coordinates & Pick<PublicPlaceSummary, "address" | "city" | "houma">;

export function hasMapCoordinates(
  place: Coordinates,
): place is { latitude: number; longitude: number } {
  return (
    place.latitude !== null &&
    place.longitude !== null &&
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    Math.abs(place.latitude) <= 90 &&
    Math.abs(place.longitude) <= 180
  );
}

export function openStreetMapHref(place: PlaceAddress): string {
  if (hasMapCoordinates(place)) {
    const { latitude, longitude } = place;
    return `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;
  }
  const query = [place.address, place.houma, place.city].filter(Boolean).join(", ");
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`;
}
