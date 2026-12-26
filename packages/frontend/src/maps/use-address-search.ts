import { isGeographicCoordinates } from "@hooma/contracts/geolocation/coordinates";
import type { GeographicLocationCandidate } from "@hooma/contracts/geolocation";
import { useEffect, useRef, useState } from "react";

/** The server paces provider requests about one second apart; typing faster than that must not queue. */
const AUTO_SEARCH_DELAY_MS = 1_000;
const AUTO_SEARCH_MIN_LENGTH = 3;

export type AddressSearch = (
  query: string,
  signal: AbortSignal,
) => Promise<readonly GeographicLocationCandidate[]>;

export interface AddressSearchMessages {
  readonly noResults?: string | undefined;
  readonly failed?: ((reason: unknown) => string) | undefined;
}

function isCandidateList(value: unknown): value is readonly GeographicLocationCandidate[] {
  return (
    Array.isArray(value) &&
    value.every(
      (match) =>
        match &&
        typeof match.label === "string" &&
        match.label.trim() &&
        isGeographicCoordinates(match),
    )
  );
}

/** One address search for every address box: it runs after typing pauses, and only the latest answers. */
export function useAddressSearch(
  search: AddressSearch | undefined,
  messages: AddressSearchMessages = {},
) {
  const [results, setResults] = useState<readonly GeographicLocationCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const running = useRef<AbortController | null>(null);
  const latest = useRef({ search, messages });
  latest.current = { search, messages };

  /** Stops the waiting or running search; results already shown stay. */
  function cancel() {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
    running.current?.abort();
    running.current = null;
    setSearching(false);
  }

  function reset() {
    cancel();
    setResults([]);
    setError("");
  }

  async function find(value: string) {
    const query = value.trim();
    reset();
    const provider = latest.current.search;
    if (!query || !provider) return;
    const controller = new AbortController();
    running.current = controller;
    setSearching(true);
    try {
      const matches: unknown = await provider(query, controller.signal);
      if (controller.signal.aborted) return;
      if (!isCandidateList(matches)) {
        setError("Address search returned invalid locations. Try again.");
        return;
      }
      setResults(matches);
      if (!matches.length)
        setError(
          latest.current.messages.noResults ?? "No locations found. Try a more specific address.",
        );
    } catch (reason) {
      if (!controller.signal.aborted)
        setError(
          latest.current.messages.failed?.(reason) ??
            "Address search is unavailable. You can still choose a map point or use GPS.",
        );
    } finally {
      if (running.current === controller) {
        running.current = null;
        setSearching(false);
      }
    }
  }

  /** Search while typing. Prefilled text never calls this, so it never starts a search. */
  function type(value: string) {
    reset();
    if (value.trim().length < AUTO_SEARCH_MIN_LENGTH) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      void find(value);
    }, AUTO_SEARCH_DELAY_MS);
  }

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
      running.current?.abort();
    },
    [],
  );

  return { results, searching, error, find, type, cancel, reset };
}
