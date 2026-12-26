import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaLiveChallenge, ArenaOwnStream } from "@hooma/contracts/arena-live";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { athleteName } from "../athlete-name";
import { agreedText } from "../challenges/arena-challenge-text";
import { VersusCard } from "../challenges/VersusCard";
import { createArenaLiveApi } from "./arena-live-api";
import { StreamLinkForm } from "./StreamLinkForm";
import { StreamPlayer } from "./StreamPlayer";
import "./arena-live.css";

/** One public challenge, watched by anyone: the two athletes' own streams, stacked. */
export function LiveChallengePage({ me }: { readonly me: MeResponse | null }) {
  const { challengeId = "" } = useParams();
  const { transport, protectedError } = useHoomaFrontend();
  const api = useMemo(() => createArenaLiveApi(transport), [transport]);
  const [view, setView] = useState<ArenaLiveChallenge | null>(null);
  const [own, setOwn] = useState<ArenaOwnStream | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [look, setLook] = useState(0);
  const again = useCallback(() => setLook((count) => count + 1), []);

  // Someone coming back from YouTube or Twitch sees what changed, without any polling.
  useEffect(() => {
    const shown = () => {
      if (document.visibilityState === "visible") again();
    };
    document.addEventListener("visibilitychange", shown);
    return () => document.removeEventListener("visibilitychange", shown);
  }, [again]);

  const username = me?.presentation.username;
  useEffect(() => {
    const controller = new AbortController();
    void api
      .watch(challengeId, controller.signal)
      .then(async (found) => {
        setView(found);
        const takesPart = [found.challenger, found.challenged].some(
          (athlete) => athlete.username === username,
        );
        setOwn(takesPart ? await api.own(challengeId, controller.signal) : null);
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return;
        setView(null);
        setMessage(protectedError(reason, "This challenge cannot be watched."));
      });
    return () => controller.abort();
  }, [api, challengeId, username, look, protectedError]);

  function change(operation: () => Promise<ArenaOwnStream>) {
    setBusy(true);
    setMessage("");
    void operation()
      .then((saved) => {
        setOwn(saved);
        again();
      })
      .catch((reason: unknown) => setMessage(protectedError(reason, "That did not work.")))
      .finally(() => setBusy(false));
  }

  return (
    <div className="page arena-live">
      <div className="hooma-lane--content">
        <p>
          <Link to={arenaPath.challenges()}>HOOMA Arena</Link>
        </p>
        {view ? <h1>{agreedText(view)}</h1> : null}
        {message ? <p role="alert">{message}</p> : null}
        {view ? <Streams view={view} onCheck={again} /> : null}
        {!view && !message ? <p role="status">Loading…</p> : null}
        {view && own ? (
          <StreamLinkForm
            own={own}
            other={opponentStream(view, own.viewerRole)}
            onJoin={(link) =>
              change(async () => {
                await api.save(challengeId, link);
                return api.goLive(challengeId);
              })
            }
            busy={busy}
            onSave={(link) => change(() => api.save(challengeId, link))}
            onLive={() => change(() => api.goLive(challengeId))}
            onRemove={() => change(() => api.remove(challengeId))}
          />
        ) : null}
      </div>
    </div>
  );
}

function opponentStream(view: ArenaLiveChallenge, viewer: ArenaOwnStream["viewerRole"]) {
  const stream = view.streams.find(({ role }) => role !== viewer);
  if (!stream) return null;
  return { name: athleteName(viewer === "CHALLENGER" ? view.challenged : view.challenger), stream };
}

function Streams({
  view,
  onCheck,
}: {
  readonly view: ArenaLiveChallenge;
  readonly onCheck: () => void;
}) {
  const sides = (["CHALLENGER", "CHALLENGED"] as const).map((role) => ({
    role,
    name: athleteName(role === "CHALLENGER" ? view.challenger : view.challenged),
    stream: view.streams.find((stream) => stream.role === role),
  }));
  const both = sides.map((side) => side.name).join(" and ");
  const [first, second] = view.streams;
  // Both pasted the same address: one camera shows them both.
  const shared =
    first && second && first.provider === second.provider && first.ref === second.ref
      ? first
      : null;
  return (
    <>
      {view.streams.length < 2 ? (
        <>
          <VersusCard
            agreed="Live challenge"
            status={view.streams.length ? "One athlete is live" : "Nobody is live yet."}
            challenger={view.challenger}
            challenged={view.challenged}
          />
          <button type="button" className="hooma-touch-action" onClick={onCheck}>
            Check again
          </button>
        </>
      ) : null}
      {shared ? (
        <section className="arena-live__side" aria-label={both}>
          <h2 dir="auto">
            {both} <small>LIVE</small>
          </h2>
          <StreamPlayer key={shared.ref} link={shared} who={both} />
        </section>
      ) : (
        sides.map(({ role, name, stream }) =>
          stream ? (
            <section key={role} className="arena-live__side" data-role={role} aria-label={name}>
              <h2 dir="auto">
                {name} <small>LIVE</small>
              </h2>
              <StreamPlayer key={stream.ref} link={stream} who={name} />
            </section>
          ) : null,
        )
      )}
    </>
  );
}
