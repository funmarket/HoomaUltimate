import { Suspense, useEffect, useMemo, useRef, useState, type ComponentType } from "react";
import type { MeResponse } from "@hooma/contracts";
import {
  ARENA_RULE_SET_IDS,
  arenaRules,
  type ArenaAthlete,
  type ArenaChallenge,
  type ArenaEnrollment,
} from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { sportLabel } from "../athletes/sports";
import { useHoomaFrontend } from "../context";
import { useArenaForm } from "./ArenaChallengeList";
import { ArenaEnrollmentPanel } from "./ArenaEnrollmentPanel";
import { AthleteCard, athleteName } from "./AthleteCard";
import { createArenaPublicApi } from "./arena-public-api";
import "../training/training-list.css";

const ADDRESS = "/gamers?section=gladiators";
/** The sports two athletes can meet in, each once. */
const SPORTS = [...new Set(ARENA_RULE_SET_IDS.map((ruleSet) => arenaRules(ruleSet).sport))];

export type WhistleWindow = ComponentType<{
  readonly username: string;
  readonly displayName: string;
  readonly onClose: () => void;
}>;

/** The challenges open with an athlete: sports you both do first. */
function offersFor(theirs: readonly AthletesSport[], mine: readonly AthletesSport[]) {
  const offers = ARENA_RULE_SET_IDS.filter((ruleSet) => theirs.includes(arenaRules(ruleSet).sport));
  const shared = (ruleSet: (typeof offers)[number]) => mine.includes(arenaRules(ruleSet).sport);
  return [...offers.filter(shared), ...offers.filter((ruleSet) => !shared(ruleSet))];
}

/** Your own card, then the athletes who chose to be shown. */
export function GladiatorsSection({
  me,
  onSent,
  onOpen,
  Whistle,
}: {
  readonly me: MeResponse | null;
  readonly onSent: (challenge: ArenaChallenge) => void;
  readonly onOpen: (challenge: ArenaChallenge) => void;
  readonly Whistle?: WhistleWindow | undefined;
}) {
  const { transport, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const [mine, setMine] = useState<ArenaEnrollment | null>(null);
  const [sport, setSport] = useState<AthletesSport | null>(null);
  const [athletes, setAthletes] = useState<readonly ArenaAthlete[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [whistled, setWhistled] = useState<ArenaAthlete | null>(null);
  const { begin, form } = useArenaForm(onSent, onOpen);
  const username = me?.presentation.username;
  const list = useRef<AbortController | null>(null);

  // The whole list belongs to one choice of sport: a late reply for another one is dropped.
  useEffect(() => {
    const abort = new AbortController();
    list.current = abort;
    setAthletes(null);
    setNextCursor(null);
    setFailed(false);
    setLoadingMore(false);
    void api.athletes({ sport }, abort.signal).then(
      (page) => {
        if (abort.signal.aborted) return;
        setAthletes(page.items);
        setNextCursor(page.nextCursor);
      },
      () => {
        if (!abort.signal.aborted) setFailed(true);
      },
    );
    return () => abort.abort();
  }, [api, sport, attempt]);

  async function loadMore() {
    const scope = list.current;
    if (!scope || !nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.athletes({ sport, cursor: nextCursor }, scope.signal);
      if (scope.signal.aborted) return;
      setAthletes((shown) => [...(shown ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
    } catch {
      if (!scope.signal.aborted) setFailed(true);
    } finally {
      if (!scope.signal.aborted) setLoadingMore(false);
    }
  }

  const challenge = (athlete: ArenaAthlete) => {
    const offers = offersFor(athlete.sports, mine?.sports ?? []);
    const [ruleSet] = offers;
    if (!ruleSet) return;
    begin({
      kind: "CHALLENGE",
      ruleSet,
      offers,
      username: athlete.username,
      name: athleteName(athlete),
    });
  };

  // A guest who pressed Challenge comes back here signed in: carry on with that athlete, once.
  useEffect(() => {
    if (!me || !athletes || !mine) return;
    const url = new URL(window.location.href);
    const to = url.searchParams.get("to");
    if (!to) return;
    url.searchParams.delete("to");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
    if (to === username) return;
    // Further down the list than this page: ask which challenge, and HOOMA checks their sports.
    challenge(
      athletes.find((one) => one.username === to) ?? {
        username: to,
        displayName: `@${to}`,
        photoUrl: null,
        nickname: null,
        sports: SPORTS,
      },
    );
  }, [me, athletes, mine]);

  const others = athletes?.filter((one) => one.username !== username) ?? [];
  const signInHref = (to?: ArenaAthlete) =>
    me
      ? null
      : authenticationHref(`${ADDRESS}${to ? `&to=${encodeURIComponent(to.username)}` : ""}`);
  return (
    <>
      {form}
      {me ? (
        <ArenaEnrollmentPanel
          presentation={me.presentation}
          onLoaded={(enrollment) => setMine(enrollment)}
        />
      ) : null}
      <section className="training-list" aria-labelledby="gladiators-title">
        <h2 id="gladiators-title">Athletes</h2>
        <div className="athlete-filter" role="group" aria-label="Sport">
          {[null, ...SPORTS].map((value) => (
            <button
              key={value ?? "ALL"}
              type="button"
              className="hooma-touch-action hooma-touch-action--selection"
              aria-pressed={sport === value}
              onClick={() => setSport(value)}
            >
              {value ? sportLabel(value) : "All"}
            </button>
          ))}
        </div>
        {others.length ? (
          <ul className="athlete-list">
            {others.map((athlete) => (
              <li key={athlete.username}>
                <AthleteCard
                  athlete={athlete}
                  signInHref={signInHref(athlete)}
                  onChallenge={
                    offersFor(athlete.sports, []).length ? () => challenge(athlete) : null
                  }
                  onWhistle={Whistle ? () => setWhistled(athlete) : null}
                />
              </li>
            ))}
          </ul>
        ) : null}
        {failed ? (
          <div className="athlete-note" role="alert">
            <p>Unable to load athletes.</p>
            <button
              type="button"
              className="hooma-touch-action"
              onClick={() => setAttempt((value) => value + 1)}
            >
              Try again
            </button>
          </div>
        ) : athletes === null ? (
          <p className="athlete-note" role="status">
            Loading athletes…
          </p>
        ) : nextCursor ? (
          <button
            type="button"
            className="hooma-touch-action"
            disabled={loadingMore}
            onClick={() => void loadMore()}
          >
            {loadingMore ? "Loading…" : "Show more athletes"}
          </button>
        ) : others.length ? null : (
          <p className="athlete-note">
            {sport
              ? `No one shown for ${sportLabel(sport)} yet.`
              : mine?.shown
                ? "You are the first one here."
                : me
                  ? "No athletes here yet. Show yourself to be the first."
                  : "No athletes here yet."}
          </p>
        )}
      </section>
      {whistled && Whistle ? (
        <Suspense fallback={null}>
          <Whistle
            username={whistled.username}
            displayName={athleteName(whistled)}
            onClose={() => setWhistled(null)}
          />
        </Suspense>
      ) : null}
    </>
  );
}
