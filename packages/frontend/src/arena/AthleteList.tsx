import { Suspense, useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import type { MeResponse } from "@hooma/contracts";
import {
  ARENA_RULE_SET_IDS,
  arenaRules,
  type ArenaAthlete,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { useHoomaFrontend } from "../context";
import { AthleteCard, athleteName } from "./AthleteCard";
import { PublicListFoot } from "./PublicListFoot";
import { createArenaPublicApi } from "./arena-public-api";
import type { ArenaFormStart } from "./ArenaForm";
import { usePublicList } from "./use-public-list";

/** The sports two athletes can meet in, each once. */
export const CHALLENGE_SPORTS = [
  ...new Set(ARENA_RULE_SET_IDS.map((ruleSet) => arenaRules(ruleSet).sport)),
];

export type WhistleWindow = ComponentType<{
  readonly username: string;
  readonly displayName: string;
  readonly onClose: () => void;
}>;

/** The athletes who chose to be shown, with Challenge and Whistle on each. */
export function AthleteList({
  me,
  sport,
  mySports,
  ruleSet,
  address,
  empty,
  begin,
  Whistle,
}: {
  readonly me: MeResponse | null;
  readonly sport: AthletesSport | null;
  /** Null until known. Challenges in these sports are offered first. */
  readonly mySports: readonly AthletesSport[] | null;
  /** The challenge this page is about, offered before any other. */
  readonly ruleSet?: ArenaRuleSet;
  /** Where a guest returns after signing in. */
  readonly address: string;
  readonly empty: string;
  readonly begin: (start: ArenaFormStart) => void;
  readonly Whistle?: WhistleWindow | undefined;
}) {
  const { transport, authenticationHref } = useHoomaFrontend();
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) => api.athletes({ sport, cursor }, signal),
    [api, sport],
  );
  const list = usePublicList<ArenaAthlete>(load);
  const [whistled, setWhistled] = useState<ArenaAthlete | null>(null);
  const username = me?.presentation.username;

  function offersFor(athlete: ArenaAthlete) {
    const rank = (one: ArenaRuleSet) =>
      one === ruleSet ? 0 : mySports?.includes(arenaRules(one).sport) ? 1 : 2;
    return ARENA_RULE_SET_IDS.filter((one) => athlete.sports.includes(arenaRules(one).sport)).sort(
      (one, other) => rank(one) - rank(other),
    );
  }

  function challenge(athlete: ArenaAthlete) {
    const offers = offersFor(athlete);
    const [first] = offers;
    if (!first) return;
    begin({
      kind: "CHALLENGE",
      ruleSet: first,
      offers,
      username: athlete.username,
      name: athleteName(athlete),
    });
  }

  // A guest who pressed Challenge comes back here signed in: carry on with that athlete, once.
  useEffect(() => {
    if (!me || !list.items || !mySports) return;
    const url = new URL(window.location.href);
    const to = url.searchParams.get("to");
    if (!to) return;
    url.searchParams.delete("to");
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}`);
    if (to === username) return;
    // Further down the list than this page: ask which challenge, and HOOMA checks their sports.
    challenge(
      list.items.find((one) => one.username === to) ?? {
        username: to,
        displayName: `@${to}`,
        photoUrl: null,
        nickname: null,
        sports: sport ? [sport] : CHALLENGE_SPORTS,
      },
    );
  }, [me, list.items, mySports]);

  const others = list.items?.filter((one) => one.username !== username) ?? [];
  return (
    <>
      {others.length ? (
        <ul className="athlete-list">
          {others.map((athlete) => (
            <li key={athlete.username}>
              <AthleteCard
                athlete={athlete}
                signInHref={
                  me
                    ? null
                    : authenticationHref(`${address}&to=${encodeURIComponent(athlete.username)}`)
                }
                onChallenge={offersFor(athlete).length ? () => challenge(athlete) : null}
                onWhistle={Whistle ? () => setWhistled(athlete) : null}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <PublicListFoot list={list} what="athletes" empty={others.length ? null : empty} />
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
