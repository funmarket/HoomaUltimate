import { useCallback, useEffect, useMemo, useState } from "react";
import type { ArenaEnrollment } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../context";
import { createArenaEnrollmentApi } from "./arena-enrollment-api";

/** The member's own place in Arena. A guest has none, and nothing is asked for one. */
export function useArenaEnrollment(userId: string | null) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaEnrollmentApi(transport), [transport]);
  const [enrollment, setEnrollment] = useState<ArenaEnrollment | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  useEffect(() => {
    setEnrollment(null);
    setError("");
    if (!userId) return;
    const abort = new AbortController();
    void api.mine(abort.signal).then(
      (current) => {
        if (!abort.signal.aborted) setEnrollment(current);
      },
      (reason) => {
        if (!abort.signal.aborted)
          setError(protectedError(reason, "Unable to load your place in Arena"));
      },
    );
    return () => abort.abort();
  }, [api, protectedError, userId, attempt]);

  return { api, enrollment, setEnrollment, error, retry };
}
