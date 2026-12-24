import type { TrainingItem, TrainingSetInput } from "@hooma/contracts/training";
import type { BuiltInExercise } from "./exercises";
import { newItem, roundSeconds } from "./training-plans";

export const GOALS = {
  STRONGER: "Get stronger",
  TONE: "Tone up",
  SWEAT: "Sweat",
  STRETCH: "Stretch",
} as const;
export const LENGTHS = [5, 10, 20, 30] as const;
export const LEVELS = ["EASY", "MEDIUM", "HARD"] as const;

export type TrainingGoal = keyof typeof GOALS;
export type TrainingLength = (typeof LENGTHS)[number];
export type TrainingLevel = (typeof LEVELS)[number];
/** Whose figure is shown and which routines come first. Everyone can use all of them. */
export type TrainingPerson = "WOMAN" | "MAN";

export type Routine = {
  readonly id: string;
  readonly name: string;
  readonly goal: TrainingGoal;
  readonly first: "WOMEN" | "MEN" | "ALL";
  readonly exercises: readonly BuiltInExercise[];
};

const routine = (
  goal: TrainingGoal,
  first: Routine["first"],
  name: string,
  ...exercises: readonly BuiltInExercise[]
): Routine => ({
  id: name.toLowerCase().replace(/[^a-z]+/g, "-"),
  name,
  goal,
  first,
  exercises,
});

/** HOOMA's own routines. A saved training keeps a copy, so these can change at any time. */
export const ROUTINES: readonly Routine[] = [
  routine("STRONGER", "WOMEN", "Strong legs", "SQUATS", "LUNGES", "WALL_SIT", "CALF_RAISES"),
  routine("STRONGER", "ALL", "Upper body", "PUSH_UPS", "BENCH_DIPS", "SHOULDER_TAPS", "SUPERMAN"),
  routine("STRONGER", "MEN", "Push-up ladder", "KNEE_PUSH_UPS", "PUSH_UPS", "CLOSE_PUSH_UPS"),
  routine("STRONGER", "MEN", "Gladiator", "EIGHT_COUNT", "SQUATS", "PUSH_UPS", "PLANK"),
  routine(
    "TONE",
    "WOMEN",
    "Glutes and core",
    "GLUTE_BRIDGE",
    "DONKEY_KICKS",
    "SIDE_LEG_RAISES",
    "PLANK",
  ),
  routine(
    "TONE",
    "MEN",
    "Core floor",
    "REVERSE_CRUNCHES",
    "FLUTTER_KICKS",
    "RUSSIAN_TWISTS",
    "SIDE_PLANK",
  ),
  routine("TONE", "ALL", "Quiet floor", "GLUTE_BRIDGE", "SUPERMAN", "LEG_RAISES", "KNEE_PUSH_UPS"),
  routine(
    "TONE",
    "WOMEN",
    "Legs and glutes",
    "REVERSE_LUNGES",
    "SIDE_LEG_RAISES",
    "GLUTE_BRIDGE",
    "CALF_RAISES",
  ),
  routine("SWEAT", "ALL", "Fast feet", "HIGH_KNEES", "MOUNTAIN_CLIMBERS", "SQUAT_JUMPS", "BURPEES"),
  routine("SWEAT", "MEN", "Boxer", "PUNCHES", "HIGH_KNEES", "PUSH_UPS", "BICYCLE_CRUNCHES"),
  routine(
    "SWEAT",
    "WOMEN",
    "No-jump sweat",
    "PUNCHES",
    "REVERSE_LUNGES",
    "SHOULDER_TAPS",
    "BICYCLE_CRUNCHES",
  ),
  routine("SWEAT", "MEN", "Inferno", "EIGHT_COUNT", "SQUAT_JUMPS", "MOUNTAIN_CLIMBERS", "V_UPS"),
  routine("STRETCH", "ALL", "Morning", "CAT_COW", "CHILDS_POSE", "HIP_STRETCH", "CHEST_STRETCH"),
  routine(
    "STRETCH",
    "ALL",
    "After a run",
    "HAMSTRING_STRETCH",
    "HIP_STRETCH",
    "CHEST_STRETCH",
    "CHILDS_POSE",
  ),
  routine("STRETCH", "ALL", "Desk break", "CHEST_STRETCH", "HAMSTRING_STRETCH", "CAT_COW"),
  routine(
    "STRETCH",
    "ALL",
    "Slow evening",
    "CHILDS_POSE",
    "HIP_STRETCH",
    "CAT_COW",
    "HAMSTRING_STRETCH",
  ),
];

/** How much is asked, and the rest between rounds. */
const EFFORT: Readonly<Record<TrainingLevel, readonly [amount: number, restSeconds: number]>> = {
  EASY: [0.7, 60],
  MEDIUM: [1, 45],
  HARD: [1.3, 30],
};

const atLevel = (item: TrainingItem, amount: number): TrainingItem => ({
  ...item,
  target: item.target && Math.max(5, Math.round(item.target * amount)),
});

/** The training a routine becomes for the time and level chosen. */
export function routinePlan(
  { name, goal, exercises }: Routine,
  minutes: TrainingLength,
  level: TrainingLevel,
): TrainingSetInput {
  const [amount, restSeconds] = goal === "STRETCH" ? [1, 0] : EFFORT[level];
  const items = exercises.map((exercise) => atLevel(newItem(exercise), amount));
  const rounds = Math.round((minutes * 60 + restSeconds) / (roundSeconds(items) + restSeconds));
  return { name, items, rounds: Math.min(20, Math.max(1, rounds)), restSeconds };
}

/** All routines for a goal, the ones made with this person in mind first. */
export function routinesFor(goal: TrainingGoal, person: TrainingPerson): readonly Routine[] {
  const own = person === "WOMAN" ? "WOMEN" : "MEN";
  const order = ({ first }: Routine) => (first === own ? 0 : first === "ALL" ? 1 : 2);
  return ROUTINES.filter((item) => item.goal === goal).sort((a, b) => order(a) - order(b));
}

const DAY_MS = 86_400_000;

/** Two routines a week, changed on Monday by the phone's own calendar, so it needs no signal. */
export function newThisWeek(now: Date): readonly [Routine, Routine] {
  // Counted in calendar days, so a change to summer time never moves Monday. Day 0 was a Thursday.
  const day = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS;
  const week = Math.floor((day + 3) / 7);
  const half = ROUTINES.length / 2;
  const turn = week % half;
  return [ROUTINES[turn]!, ROUTINES[turn + half]!];
}
