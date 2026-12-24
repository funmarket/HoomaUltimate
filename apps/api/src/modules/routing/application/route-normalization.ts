import {
  isGeographicCoordinates,
  toGeoJsonPosition,
  type GeoJsonPosition,
} from "@hooma/contracts/geolocation/coordinates";
import type { DrivingRoute } from "./routing-provider.js";

export const MAX_ROUTE_VERTICES = 100_000;

function isMetric(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function readGeometry(value: unknown): DrivingRoute["geometry"] | null {
  if (
    typeof value !== "object" ||
    value === null ||
    !("type" in value) ||
    value.type !== "LineString" ||
    !("coordinates" in value) ||
    !Array.isArray(value.coordinates) ||
    value.coordinates.length < 2 ||
    value.coordinates.length > MAX_ROUTE_VERTICES
  ) {
    return null;
  }
  const coordinates: GeoJsonPosition[] = [];
  for (const position of value.coordinates as readonly unknown[]) {
    if (!Array.isArray(position) || position.length !== 2) return null;
    const [longitude, latitude] = position as readonly unknown[];
    const point = { latitude, longitude };
    if (!isGeographicCoordinates(point)) return null;
    coordinates.push(toGeoJsonPosition(point));
  }
  return { type: "LineString", coordinates };
}

export function normalizeRoute(value: unknown, calculatedAt: number): DrivingRoute | null {
  if (
    typeof value !== "object" ||
    value === null ||
    !("distanceMeters" in value) ||
    !isMetric(value.distanceMeters) ||
    !("durationSeconds" in value) ||
    !isMetric(value.durationSeconds) ||
    !("geometry" in value) ||
    !Number.isSafeInteger(calculatedAt) ||
    calculatedAt < 0
  ) {
    return null;
  }
  const geometry = readGeometry(value.geometry);
  if (!geometry) return null;
  return {
    distanceMeters: value.distanceMeters,
    durationSeconds: value.durationSeconds,
    geometry,
    calculatedAt,
  };
}
