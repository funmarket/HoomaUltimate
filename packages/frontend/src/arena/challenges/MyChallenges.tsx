import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ArenaChallenge } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { createArenaChallengeApi } from "./arena-challenge-api";
import { ChallengeCard } from "./ChallengeCard";
import { useArenaForm } from "./use-arena-form";
import "./arena-challenges.css";

/** The member's own challenges. The one named in the address stands open. */
export function MyChallenges({
  userId,
  openId,
}: {
  readonly userId: string;
  readonly openId: string | null;
}) {
  const { transport, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const api = useMemo(() => createArenaChallengeApi(transport), [transport]);
  const [items, setItems] = useState<readonly ArenaChallenge[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [missingId, setMissingId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [attempt, setAttempt] = useState(0);
  const list = useRef<HTMLDivElement>(null);
  const lastOpen = useRef<string | null>(null);

  useEffect(() => {
    const abort = new AbortController();
    setItems(null);
    setNextCursor(null);
    setError("");
    void api.list(abort.signal).then(
      (page) => {
        if (abort.signal.aborted) return;
        setItems(page.items);
        setNextCursor(page.nextCursor);
      },
      (reason) => {
        if (!abort.signal.aborted)
          setError(protectedError(reason, "Unable to load private challenges"));
      },
    );
    return () => abort.abort();
  }, [api, protectedError, userId, attempt]);

  // A notice can lead to one that is older than this page of the list, over, or not theirs.
  const known = !openId || !items || items.some(({ id }) => id === openId);
  useEffect(() => {
    if (known || !openId) return;
    const abort = new AbortController();
    void api.get(openId, abort.signal).then(
      (found) => {
        if (!abort.signal.aborted)
          setItems((current) => [...(current ?? []).filter(({ id }) => id !== found.id), found]);
      },
      () => {
        if (!abort.signal.aborted) setMissingId(openId);
      },
    );
    return () => abort.abort();
  }, [api, known, openId]);

  // A new address starts at the top of the page; this returns to the card it is about.
  const ready = items !== null && known;
  useEffect(() => {
    const about = openId ?? lastOpen.current;
    lastOpen.current = openId;
    if (!ready || !about) return;
    const card = [...(list.current?.children ?? [])].find(
      (one) => (one as HTMLElement).dataset.challenge === about,
    );
    card?.scrollIntoView?.({ block: "start" });
  }, [openId, ready]);

  function open(id: string | null) {
    // Back from one that was opened here returns to the list, never through each one in turn.
    if (id !== openId)
      void navigate(arenaPath.challenges(id ?? undefined), { replace: openId !== null });
  }

  /** Reads the list again with this challenge in it, open, and says what happened. */
  async function show(challenge: ArenaChallenge, message: string) {
    const page = await api.list(new AbortController().signal);
    setItems([
      ...page.items,
      ...(page.items.some(({ id }) => id === challenge.id) ? [] : [challenge]),
    ]);
    setNextCursor(page.nextCursor);
    setNotice(message);
    open(challenge.id);
  }

  async function run(work: () => Promise<void>, failure: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await work();
    } catch (reason) {
      setError(protectedError(reason, failure));
    } finally {
      setBusy(false);
    }
  }
  const perform = (operation: () => Promise<ArenaChallenge>, success: string) =>
    void run(async () => show(await operation(), success), "Unable to update this challenge");
  const arrive = (challenge: ArenaChallenge, success: string) =>
    void run(() => show(challenge, success), "Unable to load private challenges");
  const { begin, form } = useArenaForm(
    (challenge, start) =>
      arrive(
        challenge,
        start.kind === "RESULT"
          ? "Result sent. The other athlete must confirm it."
          : `${start.kind === "COUNTER" ? "Suggestion" : "Challenge"} sent to @${challenge.challenged.username}.`,
      ),
    (challenge) => arrive(challenge, "This challenge is still waiting."),
  );

  const loadMore = () =>
    void run(async () => {
      if (!nextCursor) return;
      const page = await api.list(new AbortController().signal, nextCursor);
      setItems((current) => {
        const shown = current ?? [];
        return [
          ...shown,
          ...page.items.filter((one) => !shown.some((other) => other.id === one.id)),
        ];
      });
      setNextCursor(page.nextCursor);
    }, "Unable to load challenge history");

  return (
    <>
      {form}
      <section className="arena-challenges" aria-labelledby="arena-challenges-title">
        <h2 id="arena-challenges-title">My challenges</h2>
        {error ? <p role="alert">{error}</p> : null}
        {notice ? <p role="status">{notice}</p> : null}
        {openId && missingId === openId ? (
          <p role="status">That challenge is not here any more, or it is not yours.</p>
        ) : null}
        {items === null ? (
          error ? (
            <button
              type="button"
              className="hooma-touch-action"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Try again
            </button>
          ) : (
            <p role="status">Loading private challenges…</p>
          )
        ) : items.length === 0 ? (
          <>
            <p className="arena-challenges-empty">No challenges yet.</p>
            <Link
              className="hooma-touch-action hooma-touch-action--primary"
              to={arenaPath.catalogue()}
            >
              Choose a challenge
            </Link>
          </>
        ) : (
          <div className="arena-challenge-list" ref={list}>
            {items.map((challenge) => (
              <ChallengeCard
                key={challenge.id}
                api={api}
                challenge={challenge}
                open={openId === challenge.id}
                busy={busy}
                perform={perform}
                begin={begin}
                onToggle={() => open(openId === challenge.id ? null : challenge.id)}
              />
            ))}
          </div>
        )}
        {nextCursor ? (
          <button type="button" className="hooma-touch-action" disabled={busy} onClick={loadMore}>
            {busy ? "Loading…" : "Load older challenges"}
          </button>
        ) : null}
      </section>
    </>
  );
}
