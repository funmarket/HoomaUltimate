import type { RoutingProvider, RoutingProviderResult } from "../../application/routing-provider.js";
import { readBoundedJson } from "./read-bounded-json.js";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isLoopbackGateway(value: string): URL | null {
  try {
    const url = new URL(value);
    if (
      url.protocol !== "http:" ||
      url.hostname !== "127.0.0.1" ||
      !url.port ||
      url.username ||
      url.password ||
      (url.pathname !== "/" && url.pathname !== "") ||
      url.search ||
      url.hash
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

/** API-side client for the authenticated, loopback-only GM52 gateway. */
export function createOsrmGatewayClient(
  gatewayUrl: string,
  token: string,
  request: typeof fetch = fetch,
): RoutingProvider {
  const base = isLoopbackGateway(gatewayUrl);
  if (!base) throw new Error("INVALID_LOCAL_OSRM_GATEWAY_URL");
  if (!/^[A-Za-z0-9_-]{32,256}$/.test(token)) throw new Error("INVALID_OSRM_GATEWAY_TOKEN");
  const endpoint = new URL("/route", base);

  return {
    async calculate(input, signal): Promise<RoutingProviderResult> {
      let response: Response;
      try {
        response = await request(endpoint, {
          method: "POST",
          headers: {
            authorization: `Bearer ${token}`,
            "content-type": "application/json",
          },
          body: JSON.stringify(input),
          signal,
          redirect: "error",
          cache: "no-store",
        });
      } catch {
        return { ok: false, reason: "UNAVAILABLE" };
      }

      if (response.status === 429) {
        await response.body?.cancel().catch(() => {});
        return { ok: false, reason: "RATE_LIMITED" };
      }
      if (response.status === 504) {
        await response.body?.cancel().catch(() => {});
        return { ok: false, reason: "TIMEOUT" };
      }

      let body: unknown;
      try {
        body = await readBoundedJson(response);
      } catch {
        return { ok: false, reason: response.ok ? "INVALID_RESPONSE" : "UNAVAILABLE" };
      }
      if (!response.ok || !isRecord(body)) return { ok: false, reason: "UNAVAILABLE" };
      if (body.ok === false) {
        if (body.reason === "NO_ROUTE") return { ok: false, reason: "NO_ROUTE" };
        if (body.reason === "RATE_LIMITED") return { ok: false, reason: "RATE_LIMITED" };
        if (body.reason === "TIMEOUT") return { ok: false, reason: "TIMEOUT" };
        if (body.reason === "UNAVAILABLE") return { ok: false, reason: "UNAVAILABLE" };
        return { ok: false, reason: "INVALID_RESPONSE" };
      }
      if (body.ok !== true || !isRecord(body.route)) {
        return { ok: false, reason: "INVALID_RESPONSE" };
      }

      // The canonical calculator validates the forwarded route geometry and metrics again.
      return { ok: true, payload: body.route };
    },
  };
}
