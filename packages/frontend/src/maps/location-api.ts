import type { GeocodedLocation } from "@hooma/contracts/geolocation";
import type { GeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import { request, type HoomaTransport } from "../http";

export function searchLocations(transport: HoomaTransport, query: string, signal?: AbortSignal) {
  return request<readonly GeocodedLocation[]>(transport, "/api/v1/geolocation/search", {
    method: "POST",
    body: JSON.stringify({ query }),
    ...(signal ? { signal } : {}),
  });
}

export function reverseLocation(
  transport: HoomaTransport,
  coordinates: GeographicCoordinates,
  signal?: AbortSignal,
) {
  return request<GeocodedLocation | null>(transport, "/api/v1/geolocation/reverse", {
    method: "POST",
    body: JSON.stringify(coordinates),
    ...(signal ? { signal } : {}),
  });
}
