import {
  RideLocationProviderError,
  type RideLocationDiagnostic,
} from "../application/ride-location-provider-error.js";

type Operation = Pick<RideLocationDiagnostic, "provider" | "operation">;

export async function readRideLocationResponse(
  fetcher: typeof fetch,
  url: URL,
  operation: Operation,
  headers?: HeadersInit,
): Promise<Record<string, unknown>> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  let status: number | null = null;
  try {
    const response = await fetcher(url, {
      signal: controller.signal,
      ...(headers ? { headers } : {}),
    });
    status = response.status;
    if (!response.ok)
      throw new RideLocationProviderError({ ...operation, category: "http_error", status });
    const payload: unknown = await response.json();
    if (!payload || typeof payload !== "object" || Array.isArray(payload))
      throw new RideLocationProviderError({ ...operation, category: "invalid_response", status });
    return payload as Record<string, unknown>;
  } catch (error) {
    if (error instanceof RideLocationProviderError) throw error;
    throw new RideLocationProviderError({
      ...operation,
      category: controller.signal.aborted
        ? "timeout"
        : status !== null
          ? "invalid_response"
          : "transport_error",
      status,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export function isLocationCoordinate(value: unknown, bound: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= bound;
}
