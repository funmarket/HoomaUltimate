export type RideLocationDiagnostic = {
  readonly provider: "google" | "stadiamaps";
  readonly operation: "search" | "reverse";
  readonly category:
    "http_error" | "transport_error" | "timeout" | "invalid_response" | "provider_denied";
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
