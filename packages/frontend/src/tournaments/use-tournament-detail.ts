import { useCallback, useEffect, useRef, useState } from "react";
import type { TournamentDetail } from "@hooma/contracts/tournaments";
import { useHoomaFrontend } from "../context";
import type { createTournamentsApi } from "./api";

/**
 * One tournament's server state for one mounted page (the page is keyed by tournament id, so a different tournament
 * starts clean). Reads are cancelled when superseded or unmounted; actions run one at a time, refresh from the
 * server afterwards and report whether they succeeded so the caller can close or keep its editor.
 */
export function useTournamentDetail(
  tournaments: ReturnType<typeof createTournamentsApi>,
  tournamentId: string,
) {
  const { protectedError } = useHoomaFrontend();
  const errorText = useRef(protectedError);
  errorText.current = protectedError;
  const [detail, setDetail] = useState<TournamentDetail | null>(null);
  const [error, setError] = useState("");
  // The match an action failed on, so its editor can show the reason beside the fields being edited.
  const [errorScope, setErrorScope] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const read = useRef<AbortController | null>(null);
  const acting = useRef(false);

  const refresh = useCallback(async () => {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    try {
      const next = await tournaments.detail(tournamentId, controller.signal);
      if (controller.signal.aborted) return;
      setDetail(next);
      setError("");
    } catch (reason) {
      if (controller.signal.aborted) return;
      setError(errorText.current(reason, "The tournament could not be loaded"));
    }
  }, [tournaments, tournamentId]);

  useEffect(() => {
    void refresh();
    return () => read.current?.abort();
  }, [refresh]);

  const run = useCallback(
    async (action: () => Promise<unknown>, done: string, scope?: string): Promise<boolean> => {
      if (acting.current) return false;
      acting.current = true;
      setBusy(true);
      setError("");
      setErrorScope(null);
      setNotice("");
      try {
        await action();
        await refresh();
        setNotice(done);
        return true;
      } catch (reason) {
        setError(errorText.current(reason, "That could not be completed"));
        setErrorScope(scope ?? null);
        return false;
      } finally {
        acting.current = false;
        setBusy(false);
      }
    },
    [refresh],
  );

  const fail = useCallback((message: string, scope?: string) => {
    setNotice("");
    setError(message);
    setErrorScope(scope ?? null);
  }, []);

  return { detail, error, errorScope, notice, busy, run, fail };
}
