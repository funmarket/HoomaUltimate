/** One part of a planned run. */
export type Leg = { readonly kind: "WALK" | "RUN"; readonly seconds: number };

const WALK_BEFORE_AND_AFTER = 300;

/** Runs with a walk after each; the last walk becomes part of the walk home. */
function plannedRun(run: number, walk = 0, times = 1): readonly Leg[] {
  const legs: Leg[] = [{ kind: "WALK", seconds: WALK_BEFORE_AND_AFTER }];
  for (let i = 1; i <= times; i += 1) {
    legs.push({ kind: "RUN", seconds: run });
    legs.push({ kind: "WALK", seconds: walk + (i === times ? WALK_BEFORE_AND_AFTER : 0) });
  }
  return legs;
}

/** "First 5 km": nine weeks, the same run three times a week. */
export const FIRST_5K: readonly (readonly Leg[])[] = [
  plannedRun(60, 90, 8),
  plannedRun(90, 120, 6),
  plannedRun(180, 90, 5),
  plannedRun(300, 120, 3),
  plannedRun(480, 120, 2),
  plannedRun(600, 90, 2),
  plannedRun(1_500),
  plannedRun(1_680),
  plannedRun(1_800),
];

/** The part of a week's run after so much running time; null once it is over. Weeks start at 1. */
export function legAt(
  week: number,
  elapsedMs: number,
): { index: number; leg: Leg; remainingSeconds: number } | null {
  let endsAt = 0;
  for (const [index, leg] of (FIRST_5K[week - 1] ?? []).entries()) {
    endsAt += leg.seconds * 1_000;
    if (elapsedMs < endsAt) {
      return { index, leg, remainingSeconds: Math.ceil((endsAt - elapsedMs) / 1_000) };
    }
  }
  return null;
}
