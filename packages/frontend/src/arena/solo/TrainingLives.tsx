import { useCallback, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { ArenaSoloLiveList } from "@hooma/contracts/arena-solo";
import { useHoomaFrontend } from "../../context";
import "../arena-parts.css";
import { arenaPath } from "../arena-path";
import { useArena } from "../arena-context";
import { PublicListFoot } from "../PublicListFoot";
import { usePublicList } from "../use-public-list";
import { GoSoloButton } from "./GoSoloButton";
import { SoloRow } from "./SoloRow";
import { SOLO_KIND } from "./solo-text";
import { useOwnSolo, useSoloApi } from "./use-solo";

type Row = ArenaSoloLiveList["items"][number];

/** Who trains, teaches or gives advice live now; a Jam Cypher can be joined. */
export function TrainingLives() {
  const api = useSoloApi();
  const { me } = useArena();
  const { authenticationHref, protectedError } = useHoomaFrontend();
  const navigate = useNavigate();
  const [error, setError] = useState("");
  const own = useOwnSolo(me?.id ?? null);
  const load = useCallback(
    async (_cursor: string | undefined, signal: AbortSignal) => ({
      ...(await api.list(signal)),
      nextCursor: null,
    }),
    [api],
  );
  const list = usePublicList<Row>(load);
  const others = (list.items ?? []).filter(({ id }) => id !== own?.id);

  function join(id: string) {
    setError("");
    void api.stepIn(id).then(
      () => void navigate(arenaPath.liveTraining(id)),
      (reason) => setError(protectedError(reason, "You are not in the circle.")),
    );
  }

  return (
    <section aria-label="Training lives">
      <header className="arena-head arena-canvas">
        <h2>Training lives</h2>
      </header>
      {error ? (
        <p className="arena-canvas arena-note" role="alert">
          {error}
        </p>
      ) : null}
      <ul className="arena-rows gladiator-tones">
        {own ? (
          <SoloRow live={own} detail={`You are live · ${SOLO_KIND[own.kind]}`}>
            <Link
              className="arena-cta"
              aria-label={`Open ${own.name}`}
              to={arenaPath.liveTraining(own.id)}
            >
              Open
            </Link>
          </SoloRow>
        ) : null}
        {others.map((live) => (
          <SoloRow key={live.id} live={live}>
            {live.kind !== "JAM_CYPHER" ? (
              <Link
                className="arena-cta"
                data-tone="blue"
                aria-label={`Watch ${live.name}`}
                to={arenaPath.liveTraining(live.id)}
              >
                Watch
              </Link>
            ) : me ? (
              <button
                type="button"
                className="arena-cta"
                aria-label={`Join ${live.name}`}
                onClick={() => join(live.id)}
              >
                Join
              </button>
            ) : (
              <a
                className="arena-cta"
                aria-label={`Join ${live.name}`}
                href={authenticationHref(arenaPath.liveTraining(live.id)) ?? undefined}
              >
                Join
              </a>
            )}
          </SoloRow>
        ))}
      </ul>
      <PublicListFoot
        list={list}
        what="who is training"
        empty={own || others.length ? null : "Nobody is training live right now."}
      />
      {own ? null : <GoSoloButton returnTo={arenaPath.liveTraining()} />}
    </section>
  );
}
