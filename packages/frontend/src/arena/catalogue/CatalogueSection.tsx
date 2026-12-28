import { Link } from "react-router-dom";
import type { HoomaGPreset } from "@hooma/contracts/whistle";
import "../arena-parts.css";
import { arenaPath } from "../arena-path";
import {
  CHALLENGE_TYPES,
  TYPE_TILES,
  challengeName,
  challengeSize,
  type ChallengeType,
} from "../challenges/arena-challenge-text";
import { HoomaGSay } from "../HoomaGSay";
import "./challenge-type.css";

type Look = { readonly face: HoomaGPreset; readonly tone: "red" | "amber" | "blue" | "purple" };
const OWN: Look = { face: "go", tone: "amber" };
const TENNIS: Look = { face: "pass", tone: "purple" };
const LOOKS: Record<ChallengeType, Look> = {
  OWN,
  PUSH_UPS_60_SECONDS_V1: { face: "go", tone: "amber" },
  PULL_UPS_V1: { face: "respect", tone: "blue" },
  RUN_V1: { face: "calm", tone: "amber" },
  CYCLE_V1: { face: "easy", tone: "purple" },
  SWIM_V1: { face: "how", tone: "blue" },
  TENNIS_MATCH_V1: TENNIS,
  TENNIS_MATCH_V2: TENNIS,
  BOXING_MATCH_V1: { face: "no", tone: "red" },
  MMA_MATCH_V1: { face: "save", tone: "red" },
  DANCE_BATTLE_V1: { face: "goal", tone: "purple" },
  FOOTBALL_MATCH_V1: { face: "goal", tone: "blue" },
  BASKETBALL_MATCH_V1: { face: "respect", tone: "amber" },
  HANDBALL_MATCH_V1: { face: "goal", tone: "amber" },
  PADEL_MATCH_V1: { face: "pass", tone: "purple" },
  BADMINTON_MATCH_V1: { face: "how", tone: "blue" },
  ESPORTS_MATCH_V1: { face: "go", tone: "blue" },
  OWN_HIGHEST_V1: OWN,
  OWN_FASTEST_V1: OWN,
  OWN_LONGEST_V1: OWN,
  OWN_BEST_V1: OWN,
};

/** Every challenge two athletes can agree on, and room for their own. */
export function CatalogueSection() {
  return (
    <section aria-label={`${CHALLENGE_TYPES.length} types`}>
      <ul className="challenge-types">
        {TYPE_TILES.map((type) => (
          <li key={type}>
            <Link to={arenaPath.catalogue(type)} data-tone={LOOKS[type].tone}>
              <HoomaGSay preset={LOOKS[type].face} />
              <b>{challengeName(type)}</b>
              <small>{challengeSize(type)}</small>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
