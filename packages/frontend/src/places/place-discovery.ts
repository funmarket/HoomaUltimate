import type { GeocodedLocation } from "@hooma/contracts/geolocation";
import {
  geographicDistanceKm,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { hasMapCoordinates } from "./place-map-location";

function searchableText(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

export function matchesPlaceQuery(place: PublicPlaceSummary, query: string): boolean {
  const words = searchableText(query).split(" ");
  const text = searchableText([place.name, place.address, place.houma, place.city].join(" "));
  return words.every((word) => text.includes(word));
}

export function nearbyPlaces(places: readonly PublicPlaceSummary[], point: GeographicCoordinates) {
  return places
    .flatMap((place) =>
      hasMapCoordinates(place) ? [{ place, distance: geographicDistanceKm(point, place) }] : [],
    )
    .filter(({ distance }) => distance <= 25)
    .sort((left, right) => left.distance - right.distance)
    .map(({ place }) => place);
}

export function reconcilePlaceLocations(
  places: readonly PublicPlaceSummary[],
  query: string,
  external: readonly GeocodedLocation[],
) {
  const canonical = places
    .filter((place) => matchesPlaceQuery(place, query))
    .flatMap((place) =>
      hasMapCoordinates(place)
        ? [
            {
              canonicalPlace: { id: place.id, name: place.name },
              label: place.address,
              latitude: place.latitude,
              longitude: place.longitude,
            },
          ]
        : [],
    )
    .slice(0, 5);

  return [
    ...canonical,
    ...external.filter((candidate) => {
      const names = Object.values(candidate.external?.names ?? {}).map((name) =>
        searchableText(name ?? ""),
      );
      return !canonical.some(
        (place) =>
          names.includes(searchableText(place.canonicalPlace.name)) &&
          place.latitude.toFixed(7) === candidate.latitude.toFixed(7) &&
          place.longitude.toFixed(7) === candidate.longitude.toFixed(7),
      );
    }),
  ];
}
