import type { ArenaRuleSet } from "@hooma/contracts/arena";

const CARDIO = (action: string, finish: string): readonly string[] => [
  `Both ${action} the same distance. The faster time wins.`,
  finish,
];
const SETS: readonly string[] = [
  "Usually best of 3 sets: the first to win 2 sets wins.",
  "A set is 6 games with 2 clear, and a tie-break at 6–6.",
  "Write the sets each of you won.",
];

/**
 * How each sport is usually won, to read before agreeing. The athletes' own rules come on top.
 * An own challenge has none: the athletes say how it is won.
 */
const USUAL: Partial<Record<ArenaRuleSet, readonly string[]>> = {
  PUSH_UPS_60_SECONDS_V1: [
    "The most full push-ups in 60 seconds wins.",
    "Chest close to the floor, arms straight at the top. Half ones don't count.",
  ],
  PULL_UPS_V1: [
    "The most pull-ups without letting go of the bar wins.",
    "Start with straight arms and bring your chin over the bar.",
  ],
  RUN_V1: CARDIO("run", "Run the same route or track. No shortcuts."),
  CYCLE_V1: CARDIO("ride", "Ride the same route. No shortcuts and no riding behind a vehicle."),
  SWIM_V1: CARDIO("swim", "Same pool and stroke. Touch the wall to finish."),
  TENNIS_MATCH_V2: SETS,
  PADEL_MATCH_V1: SETS,
  BADMINTON_MATCH_V1: [
    "Usually best of 3 games: the first to win 2 games wins.",
    "A game is 21 points with 2 clear, and 30 at most.",
    "Write the games each of you won.",
  ],
  FOOTBALL_MATCH_V1: [
    "The most goals at full time wins.",
    "A level score is a draw. Agree beforehand if you want penalties.",
  ],
  BASKETBALL_MATCH_V1: [
    "The most points at the end wins.",
    "A level game usually goes to overtime.",
  ],
  HANDBALL_MATCH_V1: [
    "The most goals at full time wins.",
    "A level score is a draw. Agree beforehand if you want extra time.",
  ],
  BOXING_MATCH_V1: [
    "A knockout or a stoppage wins.",
    "Otherwise whoever boxed better over the rounds. It can be a draw.",
  ],
  MMA_MATCH_V1: [
    "A knockout, a submission or a stoppage wins.",
    "Otherwise whoever fought better over the rounds. It can be a draw.",
  ],
  ESPORTS_MATCH_V1: [
    "The higher score wins: goals, rounds, maps or points, as the game counts them.",
    "Agree on the platform and the match settings before you start.",
  ],
  DANCE_BATTLE_V1: [
    "Dancers take turns in every round.",
    "The better dancer over the rounds wins: style, timing and originality.",
  ],
};

export const usualRules = (ruleSet: ArenaRuleSet): readonly string[] => USUAL[ruleSet] ?? [];
