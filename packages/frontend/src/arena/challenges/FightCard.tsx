import { useCallback, useMemo } from "react";
import { Link, useOutletContext } from "react-router-dom";
import type { ArenaPublicChallenge } from "@hooma/contracts/arena";
import type { ArenaLiveList } from "@hooma/contracts/arena-live";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { createArenaPublicApi } from "../arena-public-api";
import { shortName } from "../athlete-name";
import { createArenaLiveApi } from "../live/arena-live-api";
import { PublicListFoot } from "../PublicListFoot";
import { usePublicList } from "../use-public-list";
import { agreedText } from "./arena-challenge-text";
import { ChallengePoster } from "./ChallengePoster";
import { PosterCard } from "./PosterCard";
import { ShareChallenge } from "./ShareChallenge";
import { OpenChallenges } from "../open/OpenChallenges";
import type { BattlesContext } from "../open/use-my-open";

type LiveNow = ArenaLiveList["items"][number];

const isToday = (time: string) => new Date(time).toDateString() === new Date().toDateString();

/** What there is to watch: who is live, then the challenges to come. */
export function FightCard() {
  const { transport } = useHoomaFrontend();
  const { open } = useOutletContext<BattlesContext>();
  const live = useMemo(() => createArenaLiveApi(transport), [transport]);
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const onNow = usePublicList<LiveNow>(
    useCallback(
      async (_cursor: string | undefined, signal: AbortSignal) => ({
        ...(await live.liveNow(signal)),
        nextCursor: null,
      }),
      [live],
    ),
  );
  const agreed = usePublicList<ArenaPublicChallenge>(
    useCallback(
      (cursor: string | undefined, signal: AbortSignal) =>
        api.challenges({ ruleSet: null, state: "ACCEPTED", cursor }, signal),
      [api],
    ),
  );
  const running = onNow.items ?? [];
  const coming = (agreed.items ?? []).filter(({ id }) => !running.some((one) => one.id === id));
  // Nobody is live yet: tonight's first live challenge leads.
  const tonight =
    onNow.items && !running.length
      ? coming
          .filter(({ decidedBy, startsAt }) => decidedBy === "CROWD" && isToday(startsAt))
          .sort((one, other) => one.startsAt.localeCompare(other.startsAt))[0]
      : undefined;
  const rest = coming.filter((one) => one !== tonight);
  return (
    <>
      <section aria-label="Tonight's main event">
        <header className="arena-head arena-canvas">
          <h2>Tonight's main event</h2>
        </header>
        {running.map((one) => (
          <article
            key={one.id}
            aria-label={`${shortName(one.challenger)} against ${shortName(one.challenged)}`}
          >
            <ChallengePoster left={one.challenger} right={one.challenged} label={agreedText(one)} />
            <div className="arena-actions">
              <Link className="arena-cta" to={arenaPath.live(one.id)}>
                WATCH LIVE
              </Link>
              <ShareChallenge challenge={{ ...one, live: true, over: false }} />
            </div>
          </article>
        ))}
        {tonight ? (
          <PosterCard challenge={tonight}>
            <div className="arena-actions">
              <Link className="arena-quiet" to={arenaPath.live(tonight.id)}>
                Where to watch
              </Link>
              <ShareChallenge challenge={{ ...tonight, live: true, over: false }} />
            </div>
          </PosterCard>
        ) : null}
        <PublicListFoot
          list={onNow}
          what="who is live"
          empty={running.length || tonight ? null : "Nobody goes live tonight yet."}
        />
      </section>
      <OpenChallenges takenIds={open.takenIds} />
      <section aria-label="Coming up">
        <header className="arena-head arena-canvas">
          <h2>Coming up</h2>
        </header>
        {rest.map((one) => (
          <PosterCard key={one.id} challenge={one}>
            <div className="arena-actions">
              <ShareChallenge
                challenge={{ ...one, live: one.decidedBy === "CROWD", over: false }}
              />
            </div>
          </PosterCard>
        ))}
        <PublicListFoot
          list={agreed}
          what="challenges"
          empty={rest.length ? null : "No other public challenge is planned."}
        />
      </section>
    </>
  );
}
