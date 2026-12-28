import { useEffect, useState, type ReactNode } from "react";
import { useNavigate, useParams } from "react-router-dom";
import type { ArenaSoloLive } from "@hooma/contracts/arena-solo";
import { useHoomaFrontend } from "../../context";
import "../arena-parts.css";
import { ArenaSheet } from "../ArenaSheet";
import { arenaPath } from "../arena-path";
import { athleteName, shortName } from "../athlete-name";
import { useArena, type AthleteAction } from "../arena-context";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import { LiveFeed } from "../live/LiveFeed";
import { PersonButton } from "../PersonButton";
import { SoloRow } from "./SoloRow";
import { NO_VOTES, SOLO_KIND } from "./solo-text";
import { useSoloApi } from "./use-solo";

/** One solo live over the list it came from. */
export function SoloLiveSheet() {
  const { liveId = "" } = useParams();
  const api = useSoloApi();
  const navigate = useNavigate();
  const { me, actionsFor, share } = useArena();
  const { protectedError, authenticationHref } = useHoomaFrontend();
  const [live, setLive] = useState<ArenaSoloLive | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  useEffect(() => {
    setLive(null);
    setError("");
    const abort = new AbortController();
    void api.shown(liveId, abort.signal).then(
      (found) => {
        if (!abort.signal.aborted) setLive(found);
      },
      (reason) => {
        if (!abort.signal.aborted) setError(protectedError(reason, "This live is not here."));
      },
    );
    return () => abort.abort();
  }, [api, liveId]);

  const close = () => void navigate(arenaPath.liveTraining());
  const own = live?.athlete.username === me?.presentation.username;
  const inCircle = live?.circle.some(({ username }) => username === me?.presentation.username);

  function act(send: () => Promise<unknown>, after: (result: unknown) => void, failed: string) {
    if (pending) return;
    setPending(true);
    setError("");
    void send().then(
      (result) => {
        setPending(false);
        after(result);
      },
      (reason) => {
        setPending(false);
        setError(protectedError(reason, failed));
      },
    );
  }

  const shareIt = (one: ArenaSoloLive) =>
    share({
      message: `${shortName(one.athlete)} is live on HOOMA`,
      note: "Send the link to anyone.",
      path: arenaPath.liveTraining(one.id),
      noPicture: true,
      card: (
        <ul className="arena-rows gladiator-tones">
          <SoloRow live={one} detail={`${shortName(one.athlete)} is live on HOOMA`}>
            {null}
          </SoloRow>
        </ul>
      ),
    });

  const title = !live ? "Live" : own ? "You are live" : `${shortName(live.athlete)} is live`;

  return (
    <ArenaSheet title={title} onClose={close}>
      {error ? (
        <p className="arena-note" role="alert">
          {error}
        </p>
      ) : null}
      {live ? (
        <>
          <ul className="arena-rows gladiator-tones">
            <li>
              <PersonButton person={live.athlete}>
                <GladiatorFace athlete={live.athlete} />
              </PersonButton>
              <div className="arena-rows__who">
                <b dir="auto">{live.name}</b>
                <small>
                  {athleteName(live.athlete)} · {SOLO_KIND[live.kind]}
                </small>
              </div>
            </li>
          </ul>
          {live.stream ? (
            <LiveFeed
              stream={live.stream}
              side="BOTH"
              name={athleteName(live.athlete)}
              reason="Say so when it doesn't belong on HOOMA. Three reports hide it."
              report={me && !own ? () => api.report(live.id) : null}
            />
          ) : (
            <p className="arena-note">This live has ended.</p>
          )}
          {live.circle.length ? (
            <p className="arena-note">
              In the circle: {live.circle.map((one) => shortName(one)).join(", ")}
            </p>
          ) : null}
          {own ? (
            <div className="arena-actions">
              {live.live ? (
                <button
                  type="button"
                  className="arena-cta"
                  disabled={pending}
                  onClick={() => act(() => api.finish(live.id), close, "You are still live.")}
                >
                  I'M FINISHED
                </button>
              ) : null}
              <button type="button" className="arena-quiet" onClick={close}>
                See it in LIVE
              </button>
              <button type="button" className="arena-quiet" onClick={() => shareIt(live)}>
                Share
              </button>
            </div>
          ) : (
            <>
              <div className="arena-actions">
                <Act action={actionsFor(live.athlete).challenge} className="arena-cta">
                  DUEL
                </Act>
                {actionsFor(live.athlete).whistle ? (
                  <Act action={actionsFor(live.athlete).whistle!} className="arena-quiet">
                    Ask a question
                  </Act>
                ) : null}
              </div>
              <div className="arena-actions">
                {live.kind === "JAM_CYPHER" && live.live ? (
                  me ? (
                    <button
                      type="button"
                      className="arena-quiet"
                      disabled={pending}
                      onClick={() =>
                        act(
                          () => (inCircle ? api.stepOut(live.id) : api.stepIn(live.id)),
                          (next) => setLive(next as ArenaSoloLive),
                          "The circle did not change.",
                        )
                      }
                    >
                      {inCircle ? "Step out" : "Join"}
                    </button>
                  ) : (
                    <a
                      className="arena-quiet"
                      href={authenticationHref(arenaPath.liveTraining(live.id)) ?? undefined}
                    >
                      Join
                    </a>
                  )
                ) : null}
                <button type="button" className="arena-quiet" onClick={() => shareIt(live)}>
                  Share
                </button>
              </div>
            </>
          )}
          <p className="arena-note">{NO_VOTES}</p>
        </>
      ) : null}
    </ArenaSheet>
  );
}

function Act({
  action,
  className,
  children,
}: {
  readonly action: AthleteAction;
  readonly className: string;
  readonly children: ReactNode;
}) {
  return action.href ? (
    <a className={className} href={action.href}>
      {children}
    </a>
  ) : (
    <button type="button" className={className} onClick={action.act}>
      {children}
    </button>
  );
}
