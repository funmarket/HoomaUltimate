import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { DrivingRouteRequest } from "./routing-provider.js";

export const MAX_ROUTE_POINTS = 22;

export function readDrivingRouteRequest(value: unknown): DrivingRouteRequest | null {
  if (
    typeof value !== "object" ||
    value === null ||
    !("profile" in value) ||
    value.profile !== "DRIVING" ||
    !("points" in value) ||
    !Array.isArray(value.points) ||
    value.points.length < 2 ||
    value.points.length > MAX_ROUTE_POINTS
  ) {
    return null;
  }
  const points = [];
  for (const point of value.points as readonly unknown[]) {
    if (!isGeographicCoordinates(point)) return null;
    points.push({ latitude: point.latitude, longitude: point.longitude });
  }
  return { profile: "DRIVING", points };
}
