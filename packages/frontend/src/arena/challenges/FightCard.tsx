import { useCallback, useMemo, useState } from "react";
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
import { OpenChallenges, useOpenList } from "../open/OpenChallenges";
import type { BattlesContext } from "../open/use-my-open";

type LiveNow = ArenaLiveList["items"][number];

const isToday = (time: string) => new Date(time).toDateString() === new Date().toDateString();

const PARTS = [
  ["all", "All"],
  ["open", "Open"],
  ["tonight", "Tonight's events"],
  ["coming", "Coming up"],
] as const;

/** The fight card: all of it, or one part: to take, tonight's events, what is coming. */
export function FightCard() {
  const { transport } = useHoomaFrontend();
  const { open } = useOutletContext<BattlesContext>();
  const [part, setPart] = useState<(typeof PARTS)[number][0]>("all");
  const posted = useOpenList();
  const shows = (id: (typeof PARTS)[number][0]) => part === "all" || part === id;
  // Under All, an empty part says nothing: the card says once that it is empty.
  const none = (words: string) => (part === "all" ? null : words);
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
  const bare = [posted, onNow, agreed].every((list) => list.items?.length === 0 && !list.more);
  return (
    <>
      <div className="arena-parts arena-canvas" role="group" aria-label="Challenges">
        {PARTS.map(([id, label]) => (
          <button key={id} type="button" aria-pressed={part === id} onClick={() => setPart(id)}>
            {label}
          </button>
        ))}
      </div>
      {shows("open") ? (
        <OpenChallenges
          list={posted}
          takenIds={open.takenIds}
          empty={none("Nobody is looking for an opponent right now.")}
        />
      ) : null}
      {shows("tonight") ? (
        <section aria-label="Tonight's events">
          {running.map((one) => (
            <article
              key={one.id}
              aria-label={`${shortName(one.challenger)} against ${shortName(one.challenged)}`}
            >
              <ChallengePoster
                left={one.challenger}
                right={one.challenged}
                label={agreedText(one)}
              />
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
            empty={running.length || tonight ? null : none("Nobody goes live tonight yet.")}
          />
        </section>
      ) : null}
      {shows("coming") ? (
        <section aria-label="Coming up">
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
            empty={rest.length ? null : none("No other public challenge is planned.")}
          />
        </section>
      ) : null}
      {part === "all" && bare ? (
        <p className="arena-canvas arena-note">Nothing on the fight card yet.</p>
      ) : null}
    </>
  );
}
