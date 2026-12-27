import { useCallback, useId, useMemo } from "react";
import { Link } from "react-router-dom";
import type { ArenaPublicChallenge, ArenaRuleSet } from "@hooma/contracts/arena";
import { useHoomaFrontend } from "../../context";
import { PublicListFoot } from "../PublicListFoot";
import { VersusCard } from "./VersusCard";
import { agreedText, crowdText, scoresText } from "./arena-challenge-text";
import { arenaPath } from "../arena-path";
import { createArenaPublicApi } from "../arena-public-api";
import { usePublicList } from "../use-public-list";
import "./arena-challenges.css";
import "../arena-list.css";

/** The challenges both athletes made public. */
export function PublicChallenges({
  title,
  ruleSet = null,
  without,
}: {
  readonly title: string;
  readonly ruleSet?: ArenaRuleSet | null;
  /** The member whose challenges already stand above. */
  readonly without?: string | undefined;
}) {
  const { transport } = useHoomaFrontend();
  const api = useMemo(() => createArenaPublicApi(transport), [transport]);
  const load = useCallback(
    (cursor: string | undefined, signal: AbortSignal) =>
      api.challenges({ ruleSet, cursor }, signal),
    [api, ruleSet],
  );
  const list = usePublicList<ArenaPublicChallenge>(load);
  const titleId = useId();
  const shown =
    list.items?.filter(
      (one) => ![one.challenger.username, one.challenged.username].includes(without ?? ""),
    ) ?? [];
  return (
    <section className="arena-challenges" aria-labelledby={titleId}>
      <h2 id={titleId}>{title}</h2>
      {shown.length ? (
        <div className="arena-challenge-list">
          {shown.map((one) => (
            <VersusCard
              key={one.id}
              agreed={agreedText(one)}
              status={one.state === "COMPLETED" ? "Confirmed result" : "Accepted"}
              challenger={one.challenger}
              challenged={one.challenged}
              result={
                one.crowdWinner
                  ? crowdText(one, one.crowdWinner)
                  : one.result
                    ? scoresText(one, one.result)
                    : undefined
              }
            >
              <Link className="hooma-touch-action" to={arenaPath.live(one.id)}>
                Watch
              </Link>
            </VersusCard>
          ))}
        </div>
      ) : null}
      <PublicListFoot
        list={list}
        what="challenges"
        empty={
          shown.length
            ? null
            : without
              ? "No other public challenges yet."
              : "No public challenges yet. Both athletes choose to show one."
        }
      />
    </section>
  );
}
