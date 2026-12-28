import { Suspense, useEffect, useState, type ComponentType } from "react";
import { useSearchParams } from "react-router-dom";
import type { MeResponse } from "@hooma/contracts";
import {
  ARENA_RULE_SET_IDS,
  arenaRules,
  type ArenaAthlete,
  type ArenaChallenge,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { useHoomaFrontend } from "../context";
import { CHALLENGE_SPORTS } from "./arena-sport";
import { athleteName } from "./athlete-name";
import { useArenaForm } from "./challenges/use-arena-form";

export type WhistleWindow = ComponentType<{
  readonly username: string;
  readonly displayName: string;
  readonly onClose: () => void;
  /** The look of the page it opens from, when that is not the app's own. */
  readonly tone?: "passport";
}>;

/** What each part of Arena needs from the page around it. */
export type ArenaVisit = {
  readonly me: MeResponse | null;
  /** The app's own Whistle conversation with one person. */
  readonly Whistle?: WhistleWindow | undefined;
  readonly onSent: (challenge: ArenaChallenge) => void;
};

export type AthleteAction = {
  readonly label: string;
  /** Set for a guest: signing in, then back to this athlete. */
  readonly href: string | null;
  readonly act: () => void;
};

export type AthleteActions = {
  readonly challenge: AthleteAction;
  /** Null where the app offers no Whistle window. */
  readonly whistle: AthleteAction | null;
};

/** Challenge and Whistle with one athlete, the same from a card and from their Passport. */
export function useAthleteActions({
  me,
  Whistle,
  onSent,
  address,
  known,
  mySports,
  sport = null,
  ruleSet,
  whistleTone,
}: ArenaVisit & {
  readonly whistleTone?: "passport";
  /** Where a guest returns after signing in. */
  readonly address: string;
  /** The athletes on the page, or null while they load. */
  readonly known: readonly ArenaAthlete[] | null;
  /** Null until known. Challenges in these sports are offered first. */
  readonly mySports: readonly AthletesSport[] | null;
  readonly sport?: AthletesSport | null;
  /** The challenge this page is about, offered before any other. */
  readonly ruleSet?: ArenaRuleSet | undefined;
}) {
  const { authenticationHref } = useHoomaFrontend();
  const { begin, form } = useArenaForm(onSent);
  const [whistled, setWhistled] = useState<ArenaAthlete | null>(null);
  const [query, setQuery] = useSearchParams();

  function offersFor(athlete: ArenaAthlete) {
    // Anyone can be challenged to anything: what the two already do is only listed first.
    const rank = (one: ArenaRuleSet) => {
      const { sport: activity } = arenaRules(one);
      if (one === ruleSet) return 0;
      if (athlete.sports.includes(activity)) return mySports?.includes(activity) ? 1 : 2;
      return mySports?.includes(activity) ? 3 : 4;
    };
    return [...ARENA_RULE_SET_IDS].sort((one, other) => rank(one) - rank(other));
  }

  function challenge(athlete: ArenaAthlete) {
    const offers = offersFor(athlete);
    const first = offers[0]!;
    begin({
      kind: "CHALLENGE",
      ruleSet: first,
      offers,
      username: athlete.username,
      name: athleteName(athlete),
    });
  }

  function actionsFor(athlete: ArenaAthlete): AthleteActions {
    const action = (name: "challenge" | "whistle", label: string, act: () => void) => ({
      label,
      href: me
        ? null
        : authenticationHref(`${address}?${name}=${encodeURIComponent(athlete.username)}`),
      act,
    });
    return {
      challenge: action("challenge", "Duel", () => challenge(athlete)),
      whistle: Whistle ? action("whistle", "Whistle", () => setWhistled(athlete)) : null,
    };
  }

  // A guest who pressed a button comes back here signed in: carry on with that athlete, once.
  const wanted = query.get("challenge") ?? query.get("whistle");
  useEffect(() => {
    if (!me || !known || !mySports || !wanted) return;
    const toWhistle = query.has("whistle");
    setQuery({}, { replace: true });
    if (wanted === me.presentation.username) return;
    // Further down the list than this page: ask which challenge, and HOOMA checks they are in Arena.
    const athlete = known.find((one) => one.username === wanted) ?? {
      username: wanted,
      displayName: `@${wanted}`,
      photoUrl: null,
      nickname: null,
      sports: sport ? [sport] : [...CHALLENGE_SPORTS],
    };
    if (toWhistle) setWhistled(athlete);
    else challenge(athlete);
  }, [me, known, mySports, wanted]);

  return {
    actionsFor,
    begin,
    layer: (
      <>
        {form}
        {whistled && Whistle ? (
          <Suspense fallback={null}>
            <Whistle
              username={whistled.username}
              displayName={athleteName(whistled)}
              onClose={() => setWhistled(null)}
              {...(whistleTone ? { tone: whistleTone } : {})}
            />
          </Suspense>
        ) : null}
      </>
    ),
  };
}
