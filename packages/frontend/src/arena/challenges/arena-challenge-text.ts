import {
  ARENA_OFFERED_RULE_SETS,
  arenaIsTimed,
  arenaRules,
  type ArenaChallenge,
  type ArenaPublicChallenge,
  type ArenaRuleSet,
  type ArenaScores,
} from "@hooma/contracts/arena";
import { ARENA_MIN_VOTES, type ArenaTally } from "@hooma/contracts/arena-vote";
import { shortName } from "../athlete-name";

/** A challenge as it is chosen: one of HOOMA's, or one the athletes name themselves. */
export type ChallengeType = ArenaRuleSet | "OWN";

type Words = {
  readonly name: string;
  readonly rule: string;
  /** What one is, in as few words as a tile has room for. */
  readonly size: string;
};
const reps = (name: string, rule: string, size: string): Words => ({ name, rule, size });
const timed = (name: string, size: string): Words => ({ name, rule: "Fastest time wins", size });
const scored = (name: string, rule = "Most points wins"): Words => ({
  name,
  rule,
  size: "Write the score",
});
const fight = (name: string, size: string): Words => ({
  name,
  rule: "The winner of the fight, or a draw",
  size,
});
const own = (rule: string): Words => ({ name: "Own challenge", rule, size: "You name it" });

const WORDS: Record<ChallengeType, Words> = {
  OWN: { ...own("Name it, and say how you win"), name: "Your own" },
  PUSH_UPS_60_SECONDS_V1: reps("Push-ups", "Most in 60 seconds wins", "60 seconds"),
  PULL_UPS_V1: reps("Pull-ups", "Most without letting go wins", "Most reps"),
  RUN_V1: timed("Run", "1, 3, 5 or 10 km"),
  CYCLE_V1: timed("Bike", "5 to 40 km"),
  SWIM_V1: timed("Swim", "50 to 1000 m"),
  TENNIS_MATCH_V1: reps("Tennis", "The winner of the match", "One match"),
  TENNIS_MATCH_V2: scored("Tennis"),
  BOXING_MATCH_V1: fight("Boxing", "3, 4 or 6 rounds"),
  MMA_MATCH_V1: fight("MMA", "1, 3 or 5 rounds"),
  DANCE_BATTLE_V1: reps(
    "Dance battle",
    "One against one. The better dancer wins",
    "1, 2 or 3 rounds",
  ),
  FOOTBALL_MATCH_V1: scored("Football", "Most goals wins"),
  BASKETBALL_MATCH_V1: scored("Basketball"),
  HANDBALL_MATCH_V1: scored("Handball"),
  PADEL_MATCH_V1: scored("Padel"),
  BADMINTON_MATCH_V1: scored("Badminton"),
  ESPORTS_MATCH_V1: scored("Esports", "Higher score wins"),
  OWN_HIGHEST_V1: own("Highest score"),
  OWN_FASTEST_V1: own("Fastest time"),
  OWN_LONGEST_V1: own("Longest time"),
  OWN_BEST_V1: own("Best one wins"),
};

/** Offered while typing; any other game can be written. */
export const VIDEO_GAMES: readonly string[] = [
  "EA Sports FC",
  "eFootball",
  "Call of Duty",
  "Fortnite",
  "Free Fire",
  "PUBG Mobile",
  "Valorant",
  "Counter-Strike 2",
  "League of Legends",
  "Rocket League",
  "NBA 2K",
  "Tekken 8",
];

/** Everything a new challenge can be, the athletes' own first. */
export const CHALLENGE_TYPES: readonly ChallengeType[] = [
  "OWN",
  ...ARENA_OFFERED_RULE_SETS.filter((ruleSet) => !arenaRules(ruleSet).own),
];
const AFTER_DANCE = CHALLENGE_TYPES.indexOf("DANCE_BATTLE_V1") + 1;
/** The order of the tiles: the athletes' own stands after the dance battle. */
export const TYPE_TILES: readonly ChallengeType[] = [
  ...CHALLENGE_TYPES.slice(1, AFTER_DANCE),
  "OWN",
  ...CHALLENGE_TYPES.slice(AFTER_DANCE),
];
/** The ways to win a challenge the athletes name themselves. */
export const OWN_WAYS_TO_WIN: readonly ArenaRuleSet[] = ARENA_OFFERED_RULE_SETS.filter(
  (ruleSet) => arenaRules(ruleSet).own,
);
/** What a challenge under these rules is offered as today. */
export const typeOf = (ruleSet: ArenaRuleSet): ChallengeType =>
  arenaRules(ruleSet).own
    ? "OWN"
    : (CHALLENGE_TYPES.find((type) => challengeName(type) === challengeName(ruleSet)) ?? ruleSet);

export const challengeName = (type: ChallengeType) => WORDS[type].name;
export const challengeRule = (type: ChallengeType) => WORDS[type].rule;
export const challengeSize = (type: ChallengeType) => WORDS[type].size;

type Agreed = Pick<ArenaChallenge, "ruleSet" | "amount" | "title">;
/** What it is called: the athletes' own name for it, or HOOMA's. */
export const titleText = ({ ruleSet, title }: Omit<Agreed, "amount">) =>
  title ?? challengeName(ruleSet);

export function amountText(ruleSet: ArenaRuleSet, amount: number): string {
  if (arenaRules(ruleSet).unit === "ROUNDS") return amount === 1 ? "1 round" : `${amount} rounds`;
  return amount < 1000 ? `${amount} m` : `${amount / 1000} km`;
}

/** "Run · 5 km": what both athletes agreed on. */
export function agreedText({ ruleSet, amount, title }: Agreed) {
  const size =
    amount !== null
      ? amountText(ruleSet, amount)
      : ruleSet === "PUSH_UPS_60_SECONDS_V1"
        ? "60 sec"
        : "";
  return [titleText({ ruleSet, title }), size].filter(Boolean).join(" · ");
}

/** One athlete's result: "24", "21:05", or "Won" and "Lost" where only the winner is written. */
export function scoreText(ruleSet: ArenaRuleSet, score: number, other: number): string {
  const { measure } = arenaRules(ruleSet);
  if (measure === "REPS") return String(score);
  if (arenaIsTimed(ruleSet)) {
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
