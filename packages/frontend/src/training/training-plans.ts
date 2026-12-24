import {
  TRAINING_LIMITS,
  type TrainingExercise,
  type TrainingItem,
  type TrainingMode,
  type TrainingSession,
  type TrainingSetInput,
} from "@hooma/contracts/training";

type BuiltIn = Exclude<TrainingExercise, "CUSTOM">;

/** Name, what it works, and how it usually starts. */
export const EXERCISES: Readonly<
  Record<BuiltIn, readonly [name: string, note: string, mode: TrainingMode, target: number | null]>
> = {
  PUSH_UPS: ["Push-ups", "Chest and arms", "REPS", 15],
  SQUATS: ["Squats", "Legs", "REPS", 20],
  PLANK: ["Plank", "Core", "TIME", 40],
  SIT_UPS: ["Sit-ups", "Core", "REPS", 20],
  BURPEES: ["Burpees", "Whole body", "REPS", 10],
  PULL_UPS: ["Pull-ups", "Back and arms", "REPS", 8],
  LUNGES: ["Lunges", "Legs", "REPS", 20],
  JUMPING_JACKS: ["Jumping jacks", "Warm-up", "REPS", 30],
  MOUNTAIN_CLIMBERS: ["Mountain climbers", "Core and legs", "REPS", 30],
  JUMP_ROPE: ["Jump rope", "Footwork", "TIME", 60],
  RUN: ["Run", "Endurance", "STOPWATCH", null],
  SPRINT: ["Sprint", "Speed", "TIME", 20],
  STRETCH: ["Stretch", "Recovery", "TIME", 60],
};

export const DEFAULT_TARGET: Readonly<Record<TrainingMode, number | null>> = {
  REPS: 15,
  TIME: 40,
  STOPWATCH: null,
};

export function newItem(exercise: TrainingExercise, name: string | null = null): TrainingItem {
  if (exercise === "CUSTOM") return { exercise, name, mode: "REPS", target: DEFAULT_TARGET.REPS };
  const [, , mode, target] = EXERCISES[exercise];
  return { exercise, name: null, mode, target };
}

export const itemName = ({ exercise, name }: Pick<TrainingItem, "exercise" | "name">): string =>
  exercise === "CUSTOM" ? (name ?? "") : EXERCISES[exercise][0];

export const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? "" : "s"}`;

/** 40 s, 5 min, 1 min 30 s. */
export function seconds(value: number): string {
  const minutes = Math.floor(value / 60);
  const rest = value % 60;
  return [minutes ? `${minutes} min` : "", rest || !minutes ? `${rest} s` : ""]
    .filter(Boolean)
    .join(" ");
}

/** 0:40, 12:05, 1:02:05. */
export function clockText(value: number): string {
  const two = (part: number) => String(part).padStart(2, "0");
  const minutes = Math.floor(value / 60);
  return minutes < 60
    ? `${minutes}:${two(value % 60)}`
    : `${Math.floor(minutes / 60)}:${two(minutes % 60)}:${two(value % 60)}`;
}

type Plan = Pick<TrainingSetInput, "items" | "rounds" | "restSeconds">;

/** One line that says what a training is; a stopwatch has no length to promise. */
export function planLine({ items, rounds, restSeconds }: Plan): string {
  const open = items.some(({ mode }) => mode === "STOPWATCH");
  const work = items.reduce(
    (sum, { mode, target }) => sum + (mode === "REPS" ? target! * 3 : (target ?? 0)),
    0,
  );
  const total = work * rounds + restSeconds * (rounds - 1);
  return [
    plural(items.length, "exercise"),
    plural(rounds, "round"),
    open ? "stopwatch" : `about ${Math.max(1, Math.round(total / 60))} min`,
  ].join(", ");
}

/** Named after its exercises until the athlete names it. */
export const autoName = (items: readonly TrainingItem[]): string => {
  const name = items.map(itemName).join(", ");
  return name.length > TRAINING_LIMITS.nameLength
    ? `${name.slice(0, TRAINING_LIMITS.nameLength - 1).trimEnd()}…`
    : name;
};

/** What was done, one part per exercise over all rounds. */
export const resultParts = ({ items, results }: Pick<TrainingSession, "items" | "results">) =>
  items.flatMap((item, index) => {
    const total = results
      .filter(({ itemIndex }) => itemIndex === index)
      .reduce((sum, { value }) => sum + value, 0);
    if (!total) return [];
    return [{ name: itemName(item), done: item.mode === "REPS" ? String(total) : seconds(total) }];
  });

/** Starts with one tap, no form. */
export const READY_TRAININGS: readonly TrainingSetInput[] = [
  { name: "Push-ups", items: [newItem("PUSH_UPS")], rounds: 3, restSeconds: 45 },
  {
    name: "Full body",
    items: [newItem("PUSH_UPS"), newItem("SQUATS"), newItem("PLANK")],
    rounds: 3,
    restSeconds: 45,
  },
  { name: "Run with stopwatch", items: [newItem("RUN")], rounds: 1, restSeconds: 0 },
];
