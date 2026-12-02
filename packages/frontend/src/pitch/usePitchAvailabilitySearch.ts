import { useEffect, useState } from "react";
import type {
  PitchAvailabilitySearchQuery,
  PitchAvailabilitySearchResult,
} from "@hooma/contracts/pitch";
import type { PitchApi } from "./api.js";

type ProtectedError = (reason: unknown, fallback: string) => string;

export function usePitchAvailabilitySearch(
  api: PitchApi,
  query: Omit<PitchAvailabilitySearchQuery, "limit">,
  queryKey: string,
  enabled: boolean,
  protectedError: ProtectedError,
) {
  const [availability, setAvailability] = useState<PitchAvailabilitySearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) {
      setAvailability(null);
      setError("");
      return;
    }
    let current = true;
    setLoading(true);
    setError("");
    void api
      .searchAvailability({ ...query, limit: 50 })
      .then((result) => {
        if (current) setAvailability(result);
      })
      .catch((reason: unknown) => {
        if (current) setError(protectedError(reason, "Unable to search availability"));
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [api, enabled, protectedError, queryKey, query]);

  return { availability, setAvailability, loading, error };
}
