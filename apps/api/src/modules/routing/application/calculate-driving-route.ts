import { normalizeRoute } from "./route-normalization.js";
import {
  isProviderFailure,
  type RouteCalculationResult,
  type RoutingProvider,
} from "./routing-provider.js";
import { readDrivingRouteRequest } from "./routing-request.js";

const MAX_TIMEOUT_MS = 30_000;

export async function calculateDrivingRoute(
  provider: RoutingProvider,
  input: unknown,
  { signal, timeoutMs }: { readonly signal?: AbortSignal; readonly timeoutMs: number },
): Promise<RouteCalculationResult> {
  const request = readDrivingRouteRequest(input);
  if (!request || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > MAX_TIMEOUT_MS) {
    return { ok: false, reason: "INVALID_REQUEST" };
  }
  if (signal?.aborted) return { ok: false, reason: "CANCELLED" };

  const controller = new AbortController();
  return new Promise((resolve) => {
    let settled = false;
    const timeout = setTimeout(() => stop("TIMEOUT"), timeoutMs);

    function finish(result: RouteCalculationResult) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal?.removeEventListener("abort", onAbort);
      resolve(result);
    }

    function stop(reason: "TIMEOUT" | "CANCELLED") {
      finish({ ok: false, reason });
      controller.abort();
    }

    function onAbort() {
      stop("CANCELLED");
    }

    const calculate = async () => {
      try {
        const result = await provider.calculate(request, controller.signal);
        if (settled) return;
        if (result?.ok !== true) {
          const reason =
            result?.ok === false && isProviderFailure(result.reason)
              ? result.reason
              : "INVALID_RESPONSE";
          finish({ ok: false, reason });
          return;
        }
        const route = normalizeRoute(result.payload, Date.now());
        finish(route ? { ok: true, route } : { ok: false, reason: "INVALID_RESPONSE" });
      } catch {
        finish({ ok: false, reason: "UNAVAILABLE" });
      }
    };

    signal?.addEventListener("abort", onAbort, { once: true });
    void calculate();
  });
}
