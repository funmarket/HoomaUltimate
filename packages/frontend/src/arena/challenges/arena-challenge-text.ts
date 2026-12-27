import {
  arenaRules,
  type ArenaChallenge,
  type ArenaPublicChallenge,
  type ArenaRuleSet,
  type ArenaScores,
} from "@hooma/contracts/arena";
import { ARENA_MIN_VOTES, type ArenaTally } from "@hooma/contracts/arena-vote";
import { shortName } from "../athlete-name";

const NAMES: Record<ArenaRuleSet, string> = {
  PUSH_UPS_60_SECONDS_V1: "Push-ups",
  PULL_UPS_V1: "Pull-ups",
  RUN_V1: "Run",
  CYCLE_V1: "Bike",
  SWIM_V1: "Swim",
  TENNIS_MATCH_V1: "Tennis",
  BOXING_MATCH_V1: "Boxing",
  MMA_MATCH_V1: "MMA",
  DANCE_BATTLE_V1: "Dance battle",
};
const RULES: Record<ArenaRuleSet, string> = {
  PUSH_UPS_60_SECONDS_V1: "Most in 60 seconds wins",
  PULL_UPS_V1: "Most without letting go wins",
  RUN_V1: "Fastest time wins",
  CYCLE_V1: "Fastest time wins",
  SWIM_V1: "Fastest time wins",
  TENNIS_MATCH_V1: "The winner of the match",
  BOXING_MATCH_V1: "The winner of the fight, or a draw",
  MMA_MATCH_V1: "The winner of the fight, or a draw",
  DANCE_BATTLE_V1: "One against one. The better dancer wins",
};

/** What one is, in as few words as a tile has room for. */
const SIZES: Record<ArenaRuleSet, string> = {
  PUSH_UPS_60_SECONDS_V1: "60 seconds",
  PULL_UPS_V1: "Most reps",
  RUN_V1: "1, 3, 5 or 10 km",
  CYCLE_V1: "5 to 40 km",
  SWIM_V1: "50 to 1000 m",
  TENNIS_MATCH_V1: "One match",
  BOXING_MATCH_V1: "3, 4 or 6 rounds",
  MMA_MATCH_V1: "1, 3 or 5 rounds",
  DANCE_BATTLE_V1: "1, 2 or 3 rounds",
};

export const challengeName = (ruleSet: ArenaRuleSet) => NAMES[ruleSet];
export const challengeRule = (ruleSet: ArenaRuleSet) => RULES[ruleSet];
export const challengeSize = (ruleSet: ArenaRuleSet) => SIZES[ruleSet];

export function amountText(ruleSet: ArenaRuleSet, amount: number): string {
  if (arenaRules(ruleSet).unit === "ROUNDS") return amount === 1 ? "1 round" : `${amount} rounds`;
  return amount < 1000 ? `${amount} m` : `${amount / 1000} km`;
}

/** "Run · 5 km": what both athletes agreed on. */
export function agreedText({ ruleSet, amount }: Pick<ArenaChallenge, "ruleSet" | "amount">) {
  const size =
    amount !== null
      ? amountText(ruleSet, amount)
      : ruleSet === "PUSH_UPS_60_SECONDS_V1"
        ? "60 sec"
        : "";
  return [challengeName(ruleSet), size].filter(Boolean).join(" · ");
}

/** One athlete's result: "24", "21:05", or "Won" and "Lost" where only the winner is written. */
export function scoreText(ruleSet: ArenaRuleSet, score: number, other: number): string {
  const { measure } = arenaRules(ruleSet);
  if (measure === "REPS") return String(score);
  if (measure === "TIME") {
    const seconds = String(score % 60).padStart(2, "0");
    const minutes = Math.floor(score / 60);
    return minutes < 60
      ? `${minutes}:${seconds}`
      : `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, "0")}:${seconds}`;
  }
  return score === other ? "Draw" : score > other ? "Won" : "Lost";
}

type Decided = Pick<
  ArenaPublicChallenge,
  "ruleSet" | "challenger" | "challenged" | "resolution" | "winner"
>;

/** "Ana won", "Tie" or "No result". */
export function outcomeText({ challenger, challenged, resolution, winner }: Decided) {
  if (winner) return `${shortName(winner === "CHALLENGER" ? challenger : challenged)} won`;
  return resolution === "NO_RESULT" || resolution === "ADMIN_VOID" ? "No result" : "Tie";
}

export const votesIn = ({ challenger, challenged }: ArenaTally) => challenger + challenged;

/** The challenger's share of the votes, of a hundred. */
export const crowdShare = ({ challenger, challenged }: ArenaTally) =>
  Math.round((challenger / Math.max(1, challenger + challenged)) * 100);

/** Who decided it, in one line. */
export function decidedText(
  one: Decided & { readonly result: ArenaScores | null; readonly tally: ArenaTally | null },
) {
  if (one.resolution === "NO_SHOW") {
    const absent = one.winner === "CHALLENGER" ? one.challenged : one.challenger;
    return `${shortName(absent)} didn't go live`;
  }
  if (one.resolution === "NO_RESULT" || one.resolution === "ADMIN_VOID")
    return one.tally && votesIn(one.tally) < ARENA_MIN_VOTES
      ? `Fewer than ${ARENA_MIN_VOTES} people voted`
      : "It ended without a result";
  if (one.tally)
    return one.winner
      ? "The crowd decided"
      : `The crowd voted ${crowdShare(one.tally)}–${100 - crowdShare(one.tally)}`;
  if (!one.result || arenaRules(one.ruleSet).measure === "WINNER") return "Both confirmed it";
  const { challengerScore, challengedScore } = one.result;
  // The winner's score reads first.
  const scores = [
    scoreText(one.ruleSet, challengerScore, challengedScore),
    scoreText(one.ruleSet, challengedScore, challengerScore),
  ];
  if (one.winner === "CHALLENGED") scores.reverse();
  return `Both confirmed the score · ${scores.join(" to ")}`;
}

/** "Sun, Dec 27, 08:00", in the reader's own time. */
export const whenText = (startsAt: string) =>
  new Date(startsAt).toLocaleString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
