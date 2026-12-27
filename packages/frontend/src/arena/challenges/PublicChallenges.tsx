import { useCallback, useMemo } from "react";
import type { ArenaPublicChallenge, ArenaRuleSet } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { createArenaPublicApi } from "../arena-public-api";
import { PublicListFoot } from "../PublicListFoot";
import type { ArenaVisit } from "../use-athlete-actions";
import { usePublicList } from "../use-public-list";
import { PosterCard } from "./PosterCard";
import { useDuel } from "./use-duel";

/** Challenges anyone may see: the decided ones, or every one of a type. */
export function PublicChallenges({
  title,
  state,
  ruleSet = null,
  empty,
  address,
  ...visit
}: ArenaVisit & {
  readonly title: string;
  readonly state: "COMPLETED" | null;
  readonly ruleSet?: ArenaRuleSet | null;
  readonly empty: string;
  readonly address: string;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      api.challenges({ ruleSet, state, cursor }, signal),
    [api, ruleSet, state],
  );
  const list = usePublicList<ArenaPublicChallenge>(load);
  const { duel, form } = useDuel(visit, address);
  return (
    <section aria-label={title}>
      {form}
      <header className="arena-head arena-canvas">
        <h2>{title}</h2>
      </header>
      {list.items?.map((one) => (
        <PosterCard key={one.id} challenge={one}>
          {one.winner ? duel(one.winner === "CHALLENGER" ? one.challenger : one.challenged) : null}
        </PosterCard>
      ))}
      <PublicListFoot list={list} what="challenges" empty={list.items?.length ? null : empty} />
    </section>
  );
}
