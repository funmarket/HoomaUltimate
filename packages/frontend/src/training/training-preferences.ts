import {
  GOALS,
  LENGTHS,
  LEVELS,
  type TrainingGoal,
  type TrainingLength,
  type TrainingLevel,
  type TrainingPerson,
} from "./routines";

export type TrainingPreferences = {
  readonly person: TrainingPerson;
  readonly goal: TrainingGoal;
  readonly minutes: TrainingLength;
  readonly level: TrainingLevel;
};

/** Kept on this phone only: HOOMA never learns which figure somebody chose. */
const KEY = "hooma-training-choices";
const PEOPLE = ["WOMAN", "MAN"] as const;

const known = <T>(values: readonly T[], value: unknown, usual: T): T =>
  values.includes(value as T) ? (value as T) : usual;

export function readPreferences(): TrainingPreferences {
  let kept: Partial<Record<keyof TrainingPreferences, unknown>> | null = null;
  try {
    kept = JSON.parse(localStorage.getItem(KEY) ?? "null");
  } catch {
    /* Storage is blocked or holds something else: the usual choices. */
  }
  return {
    person: known(PEOPLE, kept?.person, "WOMAN"),
    goal: known(Object.keys(GOALS) as TrainingGoal[], kept?.goal, "STRONGER"),
    minutes: known(LENGTHS, kept?.minutes, 10),
    level: known(LEVELS, kept?.level, "MEDIUM"),
  };
}

export function keepPreferences(next: TrainingPreferences): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* Storage is blocked: the choice lasts until the page closes. */
  }
}
