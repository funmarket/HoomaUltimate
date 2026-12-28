import { useCallback, useMemo } from "react";
import type { ArenaPublicChallenge, ArenaRuleSet } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { createArenaPublicApi } from "../arena-public-api";
import { PublicListFoot } from "../PublicListFoot";
import type { MeResponse } from "@hooma/contracts";
import { usePublicList } from "../use-public-list";
import { PosterCard } from "./PosterCard";
import { DuelWinner } from "./DuelWinner";
import { ShareChallenge } from "./ShareChallenge";

/** Challenges anyone may see: the decided ones, or every one of a type. */
export function PublicChallenges({
  title,
  state,
  ruleSet = null,
  empty,
  address,
  me,
}: {
  readonly me: MeResponse | null;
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
  return (
    <section aria-label={title}>
      <header className="arena-head arena-canvas">
        <h2>{title}</h2>
      </header>
      {list.items?.map((one) => (
        <PosterCard key={one.id} challenge={one}>
          {one.winner ? (
            <DuelWinner
              winner={one.winner === "CHALLENGER" ? one.challenger : one.challenged}
              me={me}
              address={address}
            />
          ) : null}
          <div className="arena-actions">
            <ShareChallenge
              challenge={{
                ...one,
                live: one.state !== "COMPLETED" && one.decidedBy === "CROWD",
                over: one.state === "COMPLETED",
              }}
            />
          </div>
        </PosterCard>
      ))}
      <PublicListFoot list={list} what="challenges" empty={list.items?.length ? null : empty} />
    </section>
  );
}
