import type { GeocodedLocation } from "@hooma/contracts/geolocation";
import { request, type HoomaTransport } from "../http";

export function searchLocations(transport: HoomaTransport, query: string) {
  return request<readonly GeocodedLocation[]>(transport, "/api/v1/geolocation/search", {
    method: "POST",
    body: JSON.stringify({ query }),
  });
}
