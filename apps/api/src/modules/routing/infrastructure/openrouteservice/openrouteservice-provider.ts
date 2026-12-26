import { toGeoJsonPosition } from "@hooma/contracts/geolocation/coordinates";
import type { RoutingProvider, RoutingProviderResult } from "../../application/routing-provider.js";
import { readBoundedJson } from "../osrm/read-bounded-json.js";

const endpoint = "https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson";
/** A point further than this from a road has no route, as with the OSRM provider. */
const snapRadiusMeters = 100;
/** openrouteservice: no route between the points (2009), or no road near one of them (2010). */
const noRouteCodes: readonly unknown[] = [2009, 2010];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/**
 * The hosted openrouteservice directions API. The key stays on the server: the request carries the
 * route points and nothing about the member who asked.
 */
export function createOpenRouteServiceProvider(apiKey: string, request = fetch): RoutingProvider {
  return {
    async calculate(input, signal): Promise<RoutingProviderResult> {
      let response: Response;
      try {
        response = await request(endpoint, {
          method: "POST",
          headers: { authorization: apiKey, "content-type": "application/json" },
          body: JSON.stringify({
            coordinates: input.points.map(toGeoJsonPosition),
            radiuses: input.points.map(() => snapRadiusMeters),
            options: { avoid_features: ["ferries"] },
            instructions: false,
          }),
          signal,
          redirect: "error",
          cache: "no-store",
        });
      } catch {
        return { ok: false, reason: "UNAVAILABLE" };
      }

      // Only the status is logged: never the key, the route points or the response body.
      if (!response.ok) console.warn(`openrouteservice directions answered ${response.status}`);

      // The free plan answers 429 over the minute limit and 403 once the day's allowance is used.
      if (response.status === 429 || response.status === 403) {
        await response.body?.cancel().catch(() => {});
        return { ok: false, reason: "RATE_LIMITED" };
      }

      let body: unknown;
      try {
        body = await readBoundedJson(response);
      } catch {
        return { ok: false, reason: response.ok ? "INVALID_RESPONSE" : "UNAVAILABLE" };
      }
      if (!response.ok) {
        const code = isRecord(body) && isRecord(body.error) ? body.error.code : undefined;
        return { ok: false, reason: noRouteCodes.includes(code) ? "NO_ROUTE" : "UNAVAILABLE" };
      }

      const feature: unknown =
        isRecord(body) && Array.isArray(body.features) ? body.features[0] : undefined;
      if (!isRecord(feature) || !isRecord(feature.properties))
        return { ok: false, reason: "INVALID_RESPONSE" };
      const summary = feature.properties.summary;
      if (!isRecord(summary)) return { ok: false, reason: "INVALID_RESPONSE" };
      // openrouteservice leaves a zero distance or duration out of the summary.
      return {
        ok: true,
        payload: {
          geometry: feature.geometry,
          distanceMeters: summary.distance ?? 0,
          durationSeconds: summary.duration ?? 0,
        },
      };
    },
  };
}
