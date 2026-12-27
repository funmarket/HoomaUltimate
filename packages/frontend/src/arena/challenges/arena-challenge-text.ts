import {
  arenaCompare,
  arenaRules,
  type ArenaChallenge,
  type ArenaRuleSet,
} from "@hooma/contracts/arena";

const NAMES: Record<ArenaRuleSet, string> = {
  PUSH_UPS_60_SECONDS_V1: "Push-ups",
  PULL_UPS_V1: "Pull-ups",
  RUN_V1: "Run",
  CYCLE_V1: "Bike ride",
  SWIM_V1: "Swim",
  TENNIS_MATCH_V1: "Tennis match",
  BOXING_MATCH_V1: "Boxing match",
  MMA_MATCH_V1: "MMA match",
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
};

export const challengeName = (ruleSet: ArenaRuleSet) => NAMES[ruleSet];
export const challengeRule = (ruleSet: ArenaRuleSet) => RULES[ruleSet];

export function amountText(ruleSet: ArenaRuleSet, amount: number): string {
  if (arenaRules(ruleSet).unit === "ROUNDS") return amount === 1 ? "1 round" : `${amount} rounds`;
  return amount < 1000 ? `${amount} m` : `${amount / 1000} km`;
}

/** "1 km, 3 km, 5 km or 10 km", or nothing when there is nothing to pick. */
export function amountsText(ruleSet: ArenaRuleSet): string {
  const { amounts, unit } = arenaRules(ruleSet);
  const texts = amounts.map((amount) =>
    unit === "ROUNDS" ? String(amount) : amountText(ruleSet, amount),
  );
  const last = texts.pop();
  if (!last) return "";
  const joined = texts.length ? `${texts.join(", ")} or ${last}` : last;
  return unit === "ROUNDS" ? `${joined} rounds` : joined;
}

/** "Run · 5 km": what both athletes agreed on. */
export function agreedText({ ruleSet, amount }: Pick<ArenaChallenge, "ruleSet" | "amount">) {
  return amount === null
    ? challengeName(ruleSet)
    : `${challengeName(ruleSet)} · ${amountText(ruleSet, amount)}`;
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

type Named = Pick<ArenaChallenge["challenger"], "nickname" | "displayName">;

export function resultText(challenge: ArenaChallenge): string | undefined {
  // Two different reports are no result until an admin accepts one.
  if (challenge.status === "DISPUTED" || challenge.status === "CANCELLED") return undefined;
  if (challenge.crowdWinner) return crowdText(challenge, challenge.crowdWinner);
  const reports = challenge.resultProposals;
  const counted = reports.find(({ status }) => status === "CONFIRMED") ?? reports.at(-1);
  return counted && scoresText(challenge, counted);
}

export function crowdText(
  challenge: { readonly challenger: Named; readonly challenged: Named },
  side: "CHALLENGER" | "CHALLENGED",
): string {
  const winner = side === "CHALLENGER" ? challenge.challenger : challenge.challenged;
  return `Crowd's pick: ${winner.nickname || winner.displayName}`;
}

/** Both results in one line, with who won. */
export function scoresText(
  challenge: {
    readonly ruleSet: ArenaRuleSet;
    readonly challenger: Named;
    readonly challenged: Named;
  },
  scores: { readonly challengerScore: number; readonly challengedScore: number },
): string {
  const { ruleSet } = challenge;
  const { challengerScore: one, challengedScore: other } = scores;
  const order = arenaCompare(ruleSet, one, other);
  const winner = order > 0 ? challenge.challenger : challenge.challenged;
  const outcome = order === 0 ? "Draw" : `${winner.nickname || winner.displayName} won`;
  return arenaRules(ruleSet).measure === "WINNER"
    ? outcome
    : `${scoreText(ruleSet, one, other)} – ${scoreText(ruleSet, other, one)} · ${outcome}`;
}

/** "Sun, Dec 27, 08:00 · The lake", in the reader's own time. */
export function whenText({ startsAt, place }: Pick<ArenaChallenge, "startsAt" | "place">) {
  const time = startsAt
    ? new Date(startsAt).toLocaleString(undefined, {
        weekday: "short",
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
  return [time, place].filter(Boolean).join(" · ") || "Agree together";
}
