import { toGeoJsonPosition } from "@hooma/contracts/geolocation/coordinates";
import type { RoutingProvider, RoutingProviderResult } from "../../application/routing-provider.js";

const maxResponseBytes = 4 * 1024 * 1024;
const snapRadiusMeters = 100;

async function readBoundedJson(response: Response): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("INVALID_RESPONSE");
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      bytes += part.value.byteLength;
      if (bytes > maxResponseBytes) throw new Error("INVALID_RESPONSE");
      chunks.push(part.value);
    }
    return JSON.parse(Buffer.concat(chunks, bytes).toString("utf8"));
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function hasOrderedSnaps(route: Record<string, unknown>, waypoints: unknown[], count: number) {
  if (
    !Array.isArray(route.legs) ||
    route.legs.length !== count - 1 ||
    !isRecord(route.geometry) ||
    !Array.isArray(route.geometry.coordinates) ||
    waypoints.length !== count
  )
    return false;

  let index = 0;
  const vertices = route.geometry.coordinates as unknown[];
  for (const waypoint of waypoints) {
    if (
      !isRecord(waypoint) ||
      typeof waypoint.distance !== "number" ||
      !Number.isFinite(waypoint.distance) ||
      waypoint.distance < 0 ||
      waypoint.distance > snapRadiusMeters ||
      !Array.isArray(waypoint.location) ||
      waypoint.location.length !== 2
    )
      return false;
    const [lon, lat] = waypoint.location as unknown[];
    while (index < vertices.length) {
      const vertex = vertices[index];
      if (Array.isArray(vertex) && vertex[0] === lon && vertex[1] === lat) break;
      index++;
    }
    if (index === vertices.length) return false;
  }
  return true;
}

/** Only the standalone local gateway knows the native engine socket. */
export function createOsrmProvider(port: number, request = fetch): RoutingProvider {
  return {
    async calculate(input, signal): Promise<RoutingProviderResult> {
      const coordinates = input.points
        .map((point) =>
          toGeoJsonPosition(point)
            .map((axis) => axis.toFixed(7))
            .join(","),
        )
        .join(";");
      const radiuses = input.points.map(() => snapRadiusMeters).join(";");
      const url = `http://127.0.0.1:${port}/route/v1/driving/${coordinates}?overview=full&geometries=geojson&steps=false&alternatives=false&exclude=ferry&radiuses=${radiuses}`;
      let response: Response;
      try {
        response = await request(url, { signal, redirect: "error", cache: "no-store" });
      } catch {
        return { ok: false, reason: "UNAVAILABLE" };
      }
      if (response.status === 429 || response.status >= 500) {
        await response.body?.cancel().catch(() => {});
        return { ok: false, reason: response.status === 429 ? "RATE_LIMITED" : "UNAVAILABLE" };
      }
      try {
        const raw = await readBoundedJson(response);
        if (isRecord(raw)) {
          if (raw.code === "NoRoute" || raw.code === "NoSegment") {
            return { ok: false, reason: "NO_ROUTE" };
          }
          if (
            response.ok &&
            raw.code === "Ok" &&
            Array.isArray(raw.routes) &&
            raw.routes.length === 1
          ) {
            const route: unknown = raw.routes[0];
            if (
              isRecord(route) &&
              Array.isArray(raw.waypoints) &&
              hasOrderedSnaps(route, raw.waypoints, input.points.length)
            ) {
              return {
                ok: true,
                payload: {
                  geometry: route.geometry,
                  distanceMeters: route.distance,
                  durationSeconds: route.duration,
                },
              };
            }
          }
        }
      } catch {
        // Upstream parser details, URL, authentication and payloads stay within this boundary.
      }
      return { ok: false, reason: "INVALID_RESPONSE" };
    },
  };
}
