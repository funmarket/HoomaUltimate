import type { AthletesSport } from "./athletes.js";

/** How a result is written: counted, timed in seconds (least or most wins), or only who won. */
export type ArenaMeasure = "REPS" | "TIME" | "LONGEST" | "WINNER";

type ArenaRules = {
  readonly sport: AthletesSport;
  readonly measure: ArenaMeasure;
  readonly unit: "METRES" | "ROUNDS" | null;
  /** The distances or rounds the challenger picks from; empty when there is nothing to pick. */
  readonly amounts: readonly number[];
  /** What is counted, where "score" alone would not say it. */
  readonly counted: "goals" | "points" | null;
  /** The athletes name it themselves. */
  readonly own: boolean;
  /** The athletes say which video game they play. */
  readonly asksGame: boolean;
  /** Kept for the results made under it; a newer version is offered in its place. */
  readonly retired: boolean;
};

const rules = (
  sport: AthletesSport,
  measure: ArenaMeasure,
  more: Partial<Omit<ArenaRules, "sport" | "measure">> = {},
): ArenaRules => ({
  sport,
  measure,
  unit: null,
  amounts: [],
  counted: null,
  own: false,
  asksGame: false,
  retired: false,
  ...more,
});
const metres = (...amounts: number[]) => ({ unit: "METRES", amounts }) as const;
const rounds = (...amounts: number[]) => ({ unit: "ROUNDS", amounts }) as const;
const points = { counted: "points" } as const;
const own = { own: true } as const;

/**
 * The challenges two athletes can agree on. A rule set never changes once it has been used: a
 * different rule is a new version, so an old result keeps the rules it was made under.
 */
export const ARENA_RULE_SETS = {
  PUSH_UPS_60_SECONDS_V1: rules("GYM_FITNESS", "REPS"),
  PULL_UPS_V1: rules("GYM_FITNESS", "REPS"),
  RUN_V1: rules("RUNNING", "TIME", metres(1000, 3000, 5000, 10000)),
  CYCLE_V1: rules("CYCLING", "TIME", metres(5000, 10000, 20000, 40000)),
  SWIM_V1: rules("SWIMMING", "TIME", metres(50, 100, 400, 1000)),
  TENNIS_MATCH_V1: rules("TENNIS", "WINNER", { retired: true }),
  TENNIS_MATCH_V2: rules("TENNIS", "REPS", points),
  BOXING_MATCH_V1: rules("BOXING", "WINNER", rounds(3, 4, 6)),
  MMA_MATCH_V1: rules("MMA", "WINNER", rounds(1, 3, 5)),
  DANCE_BATTLE_V1: rules("DANCE", "WINNER", rounds(1, 2, 3)),
  FOOTBALL_MATCH_V1: rules("FOOTBALL", "REPS", { counted: "goals" }),
  BASKETBALL_MATCH_V1: rules("BASKETBALL", "REPS", points),
  HANDBALL_MATCH_V1: rules("HANDBALL", "REPS", points),
  PADEL_MATCH_V1: rules("PADEL", "REPS", points),
  BADMINTON_MATCH_V1: rules("BADMINTON", "REPS", points),
  ESPORTS_MATCH_V1: rules("ESPORTS", "REPS", { asksGame: true }),
  OWN_HIGHEST_V1: rules("OTHER", "REPS", own),
  OWN_FASTEST_V1: rules("OTHER", "TIME", own),
  OWN_LONGEST_V1: rules("OTHER", "LONGEST", own),
  OWN_BEST_V1: rules("OTHER", "WINNER", own),
} as const satisfies Record<string, ArenaRules>;

export type ArenaRuleSet = keyof typeof ARENA_RULE_SETS;
export const ARENA_RULE_SET_IDS = Object.keys(ARENA_RULE_SETS) as [ArenaRuleSet, ...ArenaRuleSet[]];

/** What a new challenge can be. */
export const ARENA_OFFERED_RULE_SETS: readonly ArenaRuleSet[] = ARENA_RULE_SET_IDS.filter(
  (id) => !ARENA_RULE_SETS[id].retired,
);

export function arenaRules(ruleSet: ArenaRuleSet): ArenaRules {
  return ARENA_RULE_SETS[ruleSet];
}

const LIMIT: Record<ArenaMeasure, number> = {
  REPS: 10_000,
  TIME: 86_400,
  LONGEST: 86_400,
  WINNER: 1,
};
const isTimed = (measure: ArenaMeasure) => measure === "TIME" || measure === "LONGEST";
export const arenaIsTimed = (ruleSet: ArenaRuleSet) => isTimed(arenaRules(ruleSet).measure);

/** Whether two scores can be a result: a time is never zero, and a match has at most one winner. */
export function arenaScoresAllowed(ruleSet: ArenaRuleSet, one: number, other: number): boolean {
  const { measure } = arenaRules(ruleSet);
  const least = isTimed(measure) ? 1 : 0;
  const inRange = [one, other].every(
    (score) => Number.isInteger(score) && score >= least && score <= LIMIT[measure],
  );
  return inRange && !(measure === "WINNER" && one + other > 1);
}

/** Above zero when the first score wins, below when the second does, zero for a draw. */
export function arenaCompare(ruleSet: ArenaRuleSet, first: number, second: number): number {
  return arenaRules(ruleSet).measure === "TIME" ? second - first : first - second;
}
