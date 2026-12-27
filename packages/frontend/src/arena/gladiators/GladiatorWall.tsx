import { useCallback, useMemo, useState, type ReactNode } from "react";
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
import { GladiatorSheet } from "./GladiatorSheet";

/** The cards of the athletes who chose to be shown, with Duel and Whistle on each. */
export function GladiatorWall({
  sport,
  name = "",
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
  /** Part of the name looked for. */
  readonly name?: string;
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
    (cursor: string | undefined, signal: AbortSignal) =>
      api.athletes({ sport, q: name, cursor }, signal),
    [api, sport, name],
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
  const [opened, setOpened] = useState<ArenaAthlete | null>(null);
  const others =
    list.items?.filter((one) => one.username !== visit.me?.presentation.username) ?? [];
  return (
    <>
      {layer}
      {opened ? (
        <GladiatorSheet
          athlete={opened}
          actions={actionsFor(opened)}
          passportHref={opened.passportOpen ? arenaPath.athlete(opened.username) : null}
          onClose={() => setOpened(null)}
        />
      ) : null}
      {above?.(begin)}
      {first || others.length ? (
        <ul className="gladiator-wall gladiator-tones" aria-label="Gladiators">
          {first ? <li>{first}</li> : null}
          {others.map((athlete) => (
            <li key={athlete.username}>
              <GladiatorCard
                athlete={athlete}
                actions={actionsFor(athlete)}
                onOpen={() => setOpened(athlete)}
              />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="gladiator-wall__foot">
        <PublicListFoot list={list} what="athletes" empty={others.length ? null : empty} />
      </div>
      {below}
    </>
  );
}
