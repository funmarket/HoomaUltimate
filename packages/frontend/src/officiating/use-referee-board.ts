import { useCallback, useEffect, useRef, useState } from "react";
import type { OfficiatingState } from "@hooma/contracts/officiating";
import { HoomaApiError } from "../http";
import type { RefereeBoardApi } from "./api";

/**
 * The Board's server state for one fixture. Each command sends the revision it was based on; a revision conflict or
 * any other refusal is shown as the server's own message, and the state is re-read so the screen never guesses.
 */
export function useRefereeBoard(api: RefereeBoardApi, tournamentId: string, matchId: string) {
  const [state, setState] = useState<OfficiatingState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(
    async (signal?: AbortSignal) => {
      const id = ++requestId.current;
      try {
        const next = await api.state(tournamentId, matchId, signal);
        if (id === requestId.current) setState(next);
      } catch (cause) {
        if (signal?.aborted) return;
        if (id === requestId.current) setError(messageOf(cause));
      }
    },
    [api, tournamentId, matchId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  /** Runs one command at a time; a refused command keeps the last good state and shows the refusal. */
  const act = useCallback(
    async (command: (current: OfficiatingState) => Promise<OfficiatingState>) => {
      if (!state || busy) return;
      setBusy(true);
      setError("");
      try {
        setState(await command(state));
      } catch (cause) {
        setError(messageOf(cause));
        await load();
      } finally {
        setBusy(false);
      }
    },
    [state, busy, load],
  );

  return { state, error, busy, act, reload: () => load() };
}

function messageOf(cause: unknown): string {
  if (cause instanceof HoomaApiError) return cause.message;
  return "The Referee Board could not be reached. Try again.";
}
