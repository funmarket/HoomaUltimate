import { useEffect, useState } from "react";
import type { ArenaLiveChallenge } from "@hooma/contracts/arena-live";
import type { ArenaOwnVote, ArenaSide } from "@hooma/contracts/arena-vote";
import { useHoomaFrontend } from "../../context";
import type { ArenaLiveApi } from "./arena-live-api";

const REFRESH_MS = 15_000;

/** The viewer's own vote, and fresh counts while voting is open and the page is on screen. */
export function useLiveVote(
  api: ArenaLiveApi,
  view: ArenaLiveChallenge | null,
  signedIn: boolean,
  refresh: () => void,
) {
  const { protectedError } = useHoomaFrontend();
  const [own, setOwn] = useState<ArenaOwnVote | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const id = view?.id;
  const open = view?.vote?.open ?? false;

  useEffect(() => {
    setOwn(null);
    if (!signedIn || !id || !open) return;
    const controller = new AbortController();
    void api.ownVote(id, controller.signal).then(setOwn, (reason: unknown) => {
      if (!controller.signal.aborted) setError(protectedError(reason, "Voting is not available."));
    });
    return () => controller.abort();
  }, [api, id, open, signedIn, protectedError]);

  useEffect(() => {
    if (!open) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [open, refresh]);

  function support(choice: ArenaSide) {
    if (!id || busy || own?.choice === choice) return;
    setBusy(true);
    setError("");
    void api
      .vote(id, choice)
      .then((saved) => {
        setOwn(saved);
        refresh();
      })
      .catch((reason: unknown) => setError(protectedError(reason, "Your vote was not saved.")))
      .finally(() => setBusy(false));
  }

  return { own, error, support: own && !own.refusal ? support : null };
}
