import { z } from "zod";
import { geographicDistanceKm, type GeographicCoordinates } from "./coordinates.js";

/** Explicit device position plus search radius. Always sent in a private no-store request body. */
export const geographicNearbySchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    radiusKm: z.number().positive().max(500),
  })
  .strict();

/** Explicit device position without a radius: orders a whole eligible set by distance. */
export const geographicOriginSchema = z
  .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
  .strict();

export type GeographicOrigin = z.infer<typeof geographicOriginSchema>;

export type GeographicNearbyQuery = z.infer<typeof geographicNearbySchema>;

type CoordinateRange = { readonly gte: number; readonly lte: number };
export type GeographicBoundsFilter =
  | { readonly latitude: CoordinateRange; readonly longitude: CoordinateRange }
  | {
      readonly latitude: CoordinateRange;
      OR: [{ longitude: { gte: number } }, { longitude: { lte: number } }];
    };

/**
 * Bounding box around a point as a plain `latitude`/`longitude` filter for the canonical Place
 * columns, including the antimeridian. It only narrows the database read; callers trim to the
 * true radius with {@link withinRadiusNearestFirst}.
 */
export function geographicBoundsFilter(
  center: { readonly lat: number; readonly lng: number },
  radiusKm: number,
): GeographicBoundsFilter {
  const latDelta = radiusKm / 110.574;
  const latitude = {
    gte: Math.max(-90, center.lat - latDelta),
    lte: Math.min(90, center.lat + latDelta),
  };
  const cosine = Math.max(0.01, Math.cos((center.lat * Math.PI) / 180));
  const longitudeDelta = Math.min(180, radiusKm / (111.32 * cosine));
  const west = center.lng - longitudeDelta;
  const east = center.lng + longitudeDelta;
  if (west < -180) {
    return {
      latitude,
      OR: [{ longitude: { gte: west + 360 } }, { longitude: { lte: east } }],
    };
  }
  if (east > 180) {
    return {
      latitude,
      OR: [{ longitude: { gte: west } }, { longitude: { lte: east - 360 } }],
    };
  }
  return { latitude, longitude: { gte: west, lte: east } };
}

/** Keep items inside the true radius, nearest first. Items without coordinates are dropped. */
export function withinRadiusNearestFirst<T>(
  items: readonly T[],
  center: { readonly lat: number; readonly lng: number },
  radiusKm: number,
  coordinatesOf: (item: T) => GeographicCoordinates | null,
): T[] {
  const point = { latitude: center.lat, longitude: center.lng };
  return items
    .flatMap((item) => {
      const coordinates = coordinatesOf(item);
      return coordinates ? [{ item, distance: geographicDistanceKm(point, coordinates) }] : [];
    })
    .filter(({ distance }) => distance <= radiusKm)
    .sort((left, right) => left.distance - right.distance)
    .map(({ item }) => item);
}

/**
 * Every item, nearest first. Items without coordinates keep their original relative order after
 * all located items, so the sort is stable and nothing eligible is dropped.
 */
export function nearestFirst<T>(
  items: readonly T[],
  origin: { readonly lat: number; readonly lng: number },
  coordinatesOf: (item: T) => GeographicCoordinates | null,
): T[] {
  const point = { latitude: origin.lat, longitude: origin.lng };
  return items
    .map((item) => {
      const coordinates = coordinatesOf(item);
      return {
        item,
        distance: coordinates ? geographicDistanceKm(point, coordinates) : Number.POSITIVE_INFINITY,
      };
    })
    .sort((left, right) =>
      left.distance === right.distance ? 0 : left.distance < right.distance ? -1 : 1,
    )
    .map(({ item }) => item);
}
