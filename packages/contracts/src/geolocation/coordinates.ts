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
