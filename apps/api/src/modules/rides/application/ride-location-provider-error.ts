export type RideLocationDiagnostic = {
  readonly provider: "openstreetmap";
  readonly operation: "search" | "reverse";
  readonly category:
    "http_error" | "transport_error" | "timeout" | "invalid_response" | "rate_limited";
  readonly status: number | null;
};

// Only these bounded facts may cross the provider boundary. Never retain the
// request URL, query, coordinates, credentials, raw body or original exception.
export class RideLocationProviderError extends Error {
  constructor(readonly diagnostic: RideLocationDiagnostic) {
    super("Ride location provider request failed");
    this.name = "RideLocationProviderError";
  }
}
