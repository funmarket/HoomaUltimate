import { useCallback, useEffect, useState } from "react";
import { ARENA_LIVE_EARLY_MS, type ArenaLiveChallenge } from "@hooma/contracts/arena-live";
import type { ArenaOwnVote, ArenaSide } from "@hooma/contracts/arena-vote";
import { useHoomaFrontend } from "../../context";
import type { ArenaLiveApi } from "./arena-live-api";

const REFRESH_MS = 15_000;

/** Whether something can change soon: it is about to start, being voted on or being counted. */
const isMoving = ({ resolution, vote, startsAt }: ArenaLiveChallenge) =>
  !resolution &&
  (vote !== null || !startsAt || Date.parse(startsAt) - Date.now() < ARENA_LIVE_EARLY_MS);

/** One live challenge, read again while it moves and the page is on screen, and the member's vote. */
export function useLiveChallenge(api: ArenaLiveApi, id: string, username: string | undefined) {
  const { protectedError } = useHoomaFrontend();
  const [view, setView] = useState<ArenaLiveChallenge | null>(null);
  const [error, setError] = useState("");
  const [own, setOwn] = useState<ArenaOwnVote | null>(null);
  const [voteError, setVoteError] = useState("");
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useState(0);
  const again = useCallback(() => setLook((count) => count + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    void api.watch(id, controller.signal).then(
      (found) => {
        if (controller.signal.aborted) return;
        setView(found);
        setError("");
      },
      (reason: unknown) => {
        if (!controller.signal.aborted)
          setError(protectedError(reason, "This challenge cannot be watched."));
      },
    );
    return () => controller.abort();
  }, [api, id, look, protectedError]);

  // Someone coming back from YouTube or Twitch sees what changed at once.
  const moving = view === null || isMoving(view);
  useEffect(() => {
    if (!moving) return;
    const whenShown = () => {
      if (document.visibilityState === "visible") again();
    };
    const timer = window.setInterval(whenShown, REFRESH_MS);
    document.addEventListener("visibilitychange", whenShown);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", whenShown);
    };
  }, [moving, again]);

  const takesPart =
    view !== null && [view.challenger, view.challenged].some((one) => one.username === username);
  const open = view?.vote?.open ?? false;
  const mayVote = Boolean(username) && open && !takesPart;
  useEffect(() => {
    setOwn(null);
    if (!mayVote) return;
    const controller = new AbortController();
    void api.ownVote(id, controller.signal).then(setOwn, (reason: unknown) => {
      if (!controller.signal.aborted)
        setVoteError(protectedError(reason, "Voting is not available."));
    });
    return () => controller.abort();
  }, [api, id, mayVote, protectedError]);

  function support(choice: ArenaSide) {
    if (busy || own?.choice === choice) return;
    setBusy(true);
    setVoteError("");
    void api
      .vote(id, choice)
      .then((saved) => {
        setOwn(saved);
        again();
      })
      .catch((reason: unknown) => setVoteError(protectedError(reason, "Your vote was not saved.")))
      .finally(() => setBusy(false));
  }

  return {
    view,
    error,
    takesPart,
    choice: own?.choice ?? null,
    /** Why the member cannot vote, or why it did not work. */
    refusal: own?.refusal ?? voteError,
    support: own && !own.refusal ? support : null,
  };
}
