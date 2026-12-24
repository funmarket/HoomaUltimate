import type { GeocodedLocation } from "../geolocation.js";

export type GeographicCoordinates = Pick<GeocodedLocation, "latitude" | "longitude">;

export type GeoJsonPosition = [longitude: number, latitude: number];

function isCoordinate(value: unknown, bound: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= bound;
}

export function isGeographicCoordinates(value: unknown): value is GeographicCoordinates {
  return (
    typeof value === "object" &&
    value !== null &&
    "latitude" in value &&
    "longitude" in value &&
    isCoordinate(value.latitude, 90) &&
    isCoordinate(value.longitude, 180)
  );
}

/** Convert a validated geographic point to a two-dimensional GeoJSON position. */
export function toGeoJsonPosition({ latitude, longitude }: GeographicCoordinates): GeoJsonPosition {
  return [longitude, latitude];
}

export function geographicDistanceKm(
  from: GeographicCoordinates,
  to: GeographicCoordinates,
): number {
  const radians = (degree: number) => (degree * Math.PI) / 180;
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const haversine =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(radians(from.latitude)) *
      Math.cos(radians(to.latitude)) *
      Math.sin(longitudeDelta / 2) ** 2;
  const a = Math.min(1, haversine);
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}
