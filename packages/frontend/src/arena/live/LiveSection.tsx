import { useHoomaTranslation } from "@hooma/ui/i18n";
import { useCallback, useMemo } from "react";
import { Link, NavLink, useLocation, useParams } from "react-router-dom";
import type { ArenaLiveList } from "@hooma/contracts/arena-live";
import { useHoomaFrontend } from "../../context";
import "../arena-parts.css";
import { TeamFixtures } from "../TeamFixtures";
import { arenaPath } from "../arena-path";
import { shortName } from "../athlete-name";
import { agreedText } from "../challenges/arena-challenge-text";
import { GladiatorFace } from "../gladiators/GladiatorFace";
import { PublicListFoot } from "../PublicListFoot";
import type { MeResponse } from "@hooma/contracts";
import { PersonButton } from "../PersonButton";
import { usePublicList } from "../use-public-list";
import { createArenaLiveApi } from "./arena-live-api";
import { LiveEvent } from "./LiveEvent";
import { TrainingLives } from "../solo/TrainingLives";

type LiveNow = ArenaLiveList["items"][number];

/** Live: challenges between two athletes, and athletes live on their own. */
export function LiveSection({ me }: { readonly me: MeResponse | null }) {
  const { pathname } = useLocation();
  const { t } = useHoomaTranslation("common");
  const filters = [
    ["All", arenaPath.live()],
    [t("arenaLabels.challenges"), arenaPath.liveBattles()],
    ["Training", arenaPath.liveTraining()],
  ] as const;
  const training = pathname.startsWith(arenaPath.liveTraining());
  const battles = pathname === arenaPath.liveBattles();
  return (
    <>
      <nav className="arena-chips" aria-label="What is live">
        {filters.map(([label, to]) => (
          <NavLink
            key={to}
            end={to !== arenaPath.liveTraining()}
            to={to}
            state={{ preserveArenaScroll: true }}
          >
            {label}
          </NavLink>
        ))}
      </nav>
      {training ? null : <LiveBattles me={me} />}
      {!training && !battles ? <TeamFixtures live /> : null}
      {battles ? null : <TrainingLives />}
    </>
  );
}

/** The challenge in the address, or the first one running, then the others. */
function LiveBattles({ me }: { readonly me: MeResponse | null }) {
  const { challengeId } = useParams();
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaLiveApi(transport), [transport]);
  const load = useCallback(
    async (_cursor: string | undefined, signal: AbortSignal) => ({
      ...(await api.liveNow(signal)),
      nextCursor: null,
    }),
    [api],
  );
  const list = usePublicList<LiveNow>(load);
  const shownId = challengeId ?? list.items?.[0]?.id;
  const others = (list.items ?? []).filter(({ id }) => id !== shownId);
  // An address can lead to a challenge that starts later, or is over.
  const isOn = !challengeId || list.items?.some(({ id }) => id === challengeId);
  return (
    <section aria-label="Live">
      <header className="arena-head arena-canvas">
        <h2>{isOn ? "Live now" : "Live"}</h2>
      </header>
      {shownId ? <LiveEvent key={shownId} api={api} id={shownId} me={me} /> : null}
      {others.length ? (
        <>
          <header className="arena-head arena-canvas">
            <h2>Also live</h2>
          </header>
          <ul className="arena-rows gladiator-tones">
            {others.map((one) => {
              const names = `${shortName(one.challenger)} vs ${shortName(one.challenged)}`;
              return (
                <li key={one.id}>
                  <PersonButton person={one.challenger}>
                    <GladiatorFace athlete={one.challenger} />
                  </PersonButton>
                  <div className="arena-rows__who">
                    <b dir="auto">{names}</b>
                    <small>
                      {agreedText(one)}
                      {one.voting ? " · Voting open" : ""}
                    </small>
                  </div>
                  <Link
                    className="arena-cta"
                    aria-label={`Watch ${names}`}
                    to={arenaPath.live(one.id)}
                  >
                    Watch
                  </Link>
                </li>
              );
            })}
          </ul>
        </>
      ) : null}
      {shownId && !list.failed ? null : (
        <PublicListFoot
          list={list}
          what="who is live"
          empty={shownId ? null : "Nobody is live right now."}
        />
      )}
      {list.items?.length === 0 && !challengeId ? (
        <div className="arena-actions">
          <Link className="arena-quiet" to={arenaPath.challenges()}>
            See what is coming up
          </Link>
        </div>
      ) : null}
    </section>
  );
}
