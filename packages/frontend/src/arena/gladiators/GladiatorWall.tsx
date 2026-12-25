import { useCallback, useMemo, type ReactNode } from "react";
import type { ArenaAthlete, ArenaRuleSet } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { useHoomaFrontend } from "../../context";
import { arenaPath } from "../arena-path";
import { createArenaPublicApi } from "../arena-public-api";
import type { ArenaFormStart } from "../challenges/ArenaForm";
import { PublicListFoot } from "../PublicListFoot";
import { useAthleteActions, type ArenaVisit } from "../use-athlete-actions";
import { usePublicList } from "../use-public-list";
import { GladiatorCard } from "./GladiatorCard";

/** The cards of the athletes who chose to be shown, with Challenge and Whistle on each. */
export function GladiatorWall({
  sport,
  mySports,
  ruleSet,
  address,
  empty,
  above,
  first,
  below,
  ...visit
}: ArenaVisit & {
  readonly sport: AthletesSport | null;
  /** Null until known. Challenges in these sports are offered first. */
  readonly mySports: readonly AthletesSport[] | null;
  readonly ruleSet?: ArenaRuleSet;
  /** Where a guest returns after signing in. */
  readonly address: string;
  readonly empty: string;
  readonly above?: (begin: (start: ArenaFormStart) => void) => ReactNode;
  /** The member's own card. */
  readonly first?: ReactNode;
  readonly below?: ReactNode;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) => api.athletes({ sport, cursor }, signal),
    [api, sport],
  );
  const list = usePublicList<ArenaAthlete>(load);
  const { actionsFor, begin, layer } = useAthleteActions({
    ...visit,
    address,
    known: list.items,
    mySports,
    sport,
    ruleSet,
  });
  const others =
    list.items?.filter((one) => one.username !== visit.me?.presentation.username) ?? [];
  return (
    <>
      {layer}
      {above?.(begin)}
      {first || others.length ? (
        <ul className="gladiator-wall">
          {first ? <li>{first}</li> : null}
          {others.map((athlete) => (
            <li key={athlete.username}>
              <GladiatorCard
                athlete={athlete}
                passportHref={arenaPath.athlete(athlete.username)}
                actions={actionsFor(athlete)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <PublicListFoot list={list} what="athletes" empty={others.length ? null : empty} />
      {below}
    </>
  );
}
