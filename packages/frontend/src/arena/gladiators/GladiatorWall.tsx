import { useCallback, useMemo, type ReactNode } from "react";
import type { MeResponse } from "@hooma/contracts";
import type { ArenaAthlete } from "@hooma/contracts/arena";
import type { AthletesSport } from "@hooma/contracts/athletes";
import { useHoomaFrontend } from "../../context";
import { useArena } from "../arena-context";
import { createArenaPublicApi } from "../arena-public-api";
import type { ChallengeType } from "../challenges/arena-challenge-text";
import { PublicListFoot } from "../PublicListFoot";
import { usePublicList } from "../use-public-list";
import { GladiatorCard } from "./GladiatorCard";

/** The cards of the athletes who chose to be shown, with Duel and Whistle on each. */
export function GladiatorWall({
  me,
  sport,
  name = "",
  type,
  address,
  empty,
  above,
  first,
  below,
}: {
  readonly me: MeResponse | null;
  readonly sport: AthletesSport | null;
  /** Part of the name looked for. */
  readonly name?: string;
  /** The challenge the page is about. */
  readonly type?: ChallengeType;
  /** Where a guest returns after signing in. */
  readonly address: string;
  readonly empty: string;
  readonly above?: ReactNode;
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
  const { actionsFor, openCard } = useArena();
  const choice = { address, type };
  const others = list.items?.filter((one) => one.username !== me?.presentation.username) ?? [];
  return (
    <>
      {above}
      {first || others.length ? (
        <ul className="gladiator-wall gladiator-tones" aria-label="Gladiators">
          {first ? <li>{first}</li> : null}
          {others.map((athlete) => (
            <li key={athlete.username}>
              <GladiatorCard
                athlete={athlete}
                actions={actionsFor(athlete, choice)}
                onOpen={() => openCard(athlete, choice)}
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
