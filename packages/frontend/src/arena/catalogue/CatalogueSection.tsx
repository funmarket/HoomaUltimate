import { Link } from "react-router-dom";
import { ARENA_RULE_SET_IDS, type ArenaRuleSet } from "@hooma/contracts/arena";
import type { HoomaGPreset } from "@hooma/contracts/whistle";
import "../arena-parts.css";
import { arenaPath } from "../arena-path";
import { challengeName, challengeSize } from "../challenges/arena-challenge-text";
import { HoomaGSay } from "../HoomaGSay";
import "./challenge-type.css";

type Look = { readonly face: HoomaGPreset; readonly tone: "red" | "amber" | "blue" | "purple" };
const LOOKS: Record<ArenaRuleSet, Look> = {
  PUSH_UPS_60_SECONDS_V1: { face: "go", tone: "amber" },
  PULL_UPS_V1: { face: "respect", tone: "blue" },
  RUN_V1: { face: "calm", tone: "amber" },
  CYCLE_V1: { face: "easy", tone: "purple" },
  SWIM_V1: { face: "how", tone: "blue" },
  TENNIS_MATCH_V1: { face: "pass", tone: "purple" },
  BOXING_MATCH_V1: { face: "no", tone: "red" },
  MMA_MATCH_V1: { face: "save", tone: "red" },
  DANCE_BATTLE_V1: { face: "goal", tone: "purple" },
};

/** Every challenge two athletes can agree on. */
export function CatalogueSection() {
  return (
    <section aria-label={`${ARENA_RULE_SET_IDS.length} types`}>
      <ul className="challenge-types">
        {ARENA_RULE_SET_IDS.map((ruleSet) => (
          <li key={ruleSet}>
            <Link to={arenaPath.catalogue(ruleSet)} data-tone={LOOKS[ruleSet].tone}>
              <HoomaGSay preset={LOOKS[ruleSet].face} />
              <b>{challengeName(ruleSet)}</b>
              <small>{challengeSize(ruleSet)}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
