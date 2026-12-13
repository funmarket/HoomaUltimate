import { useCallback, useEffect, useRef, useState } from "react";
import type { TournamentDetail } from "@hooma/contracts/tournaments";
import { useHoomaFrontend } from "../context";
import { HoomaApiError } from "../http";
import type { createTournamentsApi } from "./api";

/**
 * One tournament's server state for one mounted page (the page is keyed by tournament id, so a different tournament
 * starts clean). Reads are cancelled when superseded or unmounted; actions run one at a time, refresh from the
 * server afterwards and report whether the server accepted them so the caller can close or keep its editor. When an
 * accepted action cannot be re-read, the page says so, stays locked against re-submission and offers a reload.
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
  const [signInRequired, setSignInRequired] = useState(false);
  // A missing or forbidden tournament will not appear on retry; a network or server failure may.
  const [retryable, setRetryable] = useState(true);
  // A committed action whose follow-up read failed: what is on screen is older than the server.
  const [stale, setStale] = useState(false);
  const read = useRef<AbortController | null>(null);
  const acting = useRef(false);

  const refresh = useCallback(async (): Promise<"fresh" | "failed" | "superseded"> => {
    read.current?.abort();
    const controller = new AbortController();
    read.current = controller;
    try {
      const next = await tournaments.detail(tournamentId, controller.signal);
      if (controller.signal.aborted) return "superseded";
      setDetail(next);
      setError("");
      setSignInRequired(false);
      setRetryable(true);
      setStale(false);
      return "fresh";
    } catch (reason) {
      if (controller.signal.aborted) return "superseded";
      const api = reason instanceof HoomaApiError ? reason : null;
      setSignInRequired(api?.code === "AUTH_REQUIRED");
      setRetryable(api === null || (api.status !== 403 && api.status !== 404));
      setError(errorText.current(reason, "The tournament could not be loaded"));
      return "failed";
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
      } catch (reason) {
        setError(errorText.current(reason, "That could not be completed"));
        setErrorScope(scope ?? null);
        acting.current = false;
        setBusy(false);
        return false;
      }
      // From here the server has accepted the action; nothing below may report it as rejected.
      const outcome = await refresh();
      if (outcome === "failed") {
        setStale(true);
        setNotice(`${done} The details shown may be out of date.`);
      } else {
        setNotice(done);
      }
      acting.current = false;
      setBusy(false);
      return true;
    },
    [refresh],
  );

  const fail = useCallback((message: string, scope?: string) => {
    setNotice("");
    setError(message);
    setErrorScope(scope ?? null);
  }, []);

  const reload = useCallback(() => void refresh(), [refresh]);

  return {
    detail,
    error,
    errorScope,
    notice,
    // Locked while the screen is behind the server, so an accepted action is not submitted twice.
    busy: busy || stale,
    stale,
    signInRequired,
    retryable,
    reload,
    run,
    fail,
  };
}
