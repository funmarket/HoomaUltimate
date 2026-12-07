import type { GeographicLocationCandidate, GeocodedLocation } from "@hooma/contracts/geolocation";
import {
  geographicDistanceKm,
  type GeographicCoordinates,
} from "@hooma/contracts/geolocation/coordinates";
import type { PublicPlaceSummary } from "@hooma/contracts/places";
import { hasMapCoordinates } from "./place-map-location";

function searchableText(value: string): string {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

function aliasRank(query: string, aliases: readonly string[]): number {
  if (!query) return 0;
  const names = aliases.map(searchableText);
  if (names.includes(query)) return 3;
  if (names.some((name) => name.startsWith(query))) return 2;
  if (names.some((name) => name.includes(query))) return 1;
  return 0;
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
): readonly GeographicLocationCandidate[] {
  const normalizedQuery = searchableText(query);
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
    .sort(
      (left, right) =>
        aliasRank(normalizedQuery, [right.canonicalPlace.name]) -
        aliasRank(normalizedQuery, [left.canonicalPlace.name]),
    )
    .slice(0, 5);

  return [
    ...canonical,
    ...external
      .map((candidate) => ({
        candidate,
        aliases: Object.values(candidate.external?.names ?? {}).filter(
          (name): name is string => typeof name === "string",
        ),
      }))
      .filter(({ candidate, aliases }) => {
        const names = aliases.map(searchableText);
        return !canonical.some(
          (place) =>
            names.includes(searchableText(place.canonicalPlace.name)) &&
            place.latitude.toFixed(7) === candidate.latitude.toFixed(7) &&
            place.longitude.toFixed(7) === candidate.longitude.toFixed(7),
        );
      })
      .sort(
        (left, right) =>
          aliasRank(normalizedQuery, right.aliases) - aliasRank(normalizedQuery, left.aliases),
      )
      .map(({ candidate }) => candidate),
  ];
}
