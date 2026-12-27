import { useMemo, useState } from "react";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { HoomaApiError } from "../../http";
import { createArenaChallengeApi } from "./arena-challenge-api";

/** Sends one form: once at a time, and with the refusal in plain words. */
export function useSendChallenge(onDone: (challenge: ArenaChallenge) => void, fallback: string) {
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaChallengeApi(transport), [transport]);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function send(
    operation: () => Promise<ArenaChallenge>,
    onRefused?: (reason: HoomaApiError) => void,
  ) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      onDone(await operation());
    } catch (reason) {
      setError(protectedError(reason, fallback));
      if (reason instanceof HoomaApiError) onRefused?.(reason);
    } finally {
      setPending(false);
    }
  }
  return { api, pending, error, setError, send };
}
