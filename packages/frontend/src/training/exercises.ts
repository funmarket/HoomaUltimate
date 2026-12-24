import type { TrainingExercise, TrainingMode } from "@hooma/contracts/training";

export type BuiltInExercise = Exclude<TrainingExercise, "CUSTOM">;

/** What an exercise mostly works. A swap stays inside one of these. */
export const MUSCLES = {
  LEGS: "Legs",
  GLUTES: "Glutes",
  ABS: "Abs",
  CHEST: "Chest",
  ARMS: "Arms and shoulders",
  BACK: "Back",
  WHOLE_BODY: "Whole body",
  MOBILITY: "Stretching",
} as const;
export type Muscle = keyof typeof MUSCLES;

export type Exercise = {
  readonly name: string;
  readonly muscle: Muscle;
  /** One thing to think about while doing it. */
  readonly tip: string;
  /** How it usually starts. */
  readonly mode: TrainingMode;
  readonly target: number | null;
  /** No jumping or running: nobody below notices. */
  readonly quiet: boolean;
};

export const EXERCISES: Readonly<Record<BuiltInExercise, Exercise>> = {
  SQUATS: {
    name: "Squats",
    muscle: "LEGS",
    tip: "Push your hips back and keep your heels down.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  LUNGES: {
    name: "Lunges",
    muscle: "LEGS",
    tip: "Take a long step and keep the front knee above the ankle.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  REVERSE_LUNGES: {
    name: "Reverse lunges",
    muscle: "LEGS",
    tip: "Step back softly and keep your chest up.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  WALL_SIT: {
    name: "Wall sit",
    muscle: "LEGS",
    tip: "Back flat on the wall, thighs level with the floor.",
    mode: "TIME",
    target: 30,
    quiet: true,
  },
  CALF_RAISES: {
    name: "Calf raises",
    muscle: "LEGS",
    tip: "Rise high on your toes and come down slowly.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  SQUAT_JUMPS: {
    name: "Squat jumps",
    muscle: "LEGS",
    tip: "Land softly with bent knees.",
    mode: "REPS",
    target: 12,
    quiet: false,
  },
  GLUTE_BRIDGE: {
    name: "Glute bridge",
    muscle: "GLUTES",
    tip: "Push through your heels and squeeze at the top.",
    mode: "REPS",
    target: 15,
    quiet: true,
  },
  DONKEY_KICKS: {
    name: "Donkey kicks",
    muscle: "GLUTES",
    tip: "Push one foot to the ceiling. Keep your back still.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  SIDE_LEG_RAISES: {
    name: "Side leg raises",
    muscle: "GLUTES",
    tip: "Lift slowly, half on each side.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  PLANK: {
    name: "Plank",
    muscle: "ABS",
    tip: "One straight line from head to heels. Keep breathing.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  SIDE_PLANK: {
    name: "Side plank",
    muscle: "ABS",
    tip: "Hips high. Change sides halfway.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  SIT_UPS: {
    name: "Sit-ups",
    muscle: "ABS",
    tip: "Come up with your stomach. Do not pull your neck.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  LEG_RAISES: {
    name: "Leg raises",
    muscle: "ABS",
    tip: "Lower slowly and keep your lower back on the floor.",
    mode: "REPS",
    target: 12,
    quiet: true,
  },
  REVERSE_CRUNCHES: {
    name: "Reverse crunches",
    muscle: "ABS",
    tip: "Pull your knees in and lift your hips a little.",
    mode: "REPS",
    target: 15,
    quiet: true,
  },
  BICYCLE_CRUNCHES: {
    name: "Bicycle crunches",
    muscle: "ABS",
    tip: "Bring one elbow toward the other knee, slowly.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  FLUTTER_KICKS: {
    name: "Flutter kicks",
    muscle: "ABS",
    tip: "Small kicks. Keep your lower back on the floor.",
    mode: "TIME",
    target: 30,
    quiet: true,
  },
  RUSSIAN_TWISTS: {
    name: "Russian twists",
    muscle: "ABS",
    tip: "Lean back a little and turn your shoulders.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  V_UPS: {
    name: "V-ups",
    muscle: "ABS",
    tip: "Reach for your feet and come down slowly.",
    mode: "REPS",
    target: 10,
    quiet: true,
  },
  PUSH_UPS: {
    name: "Push-ups",
    muscle: "CHEST",
    tip: "Hands under your shoulders, body straight.",
    mode: "REPS",
    target: 15,
    quiet: true,
  },
  KNEE_PUSH_UPS: {
    name: "Knee push-ups",
    muscle: "CHEST",
    tip: "Straight line from head to knees.",
    mode: "REPS",
    target: 12,
    quiet: true,
  },
  CLOSE_PUSH_UPS: {
    name: "Close push-ups",
    muscle: "CHEST",
    tip: "Hands close together, elbows near your body.",
    mode: "REPS",
    target: 10,
    quiet: true,
  },
  BENCH_DIPS: {
    name: "Bench dips",
    muscle: "ARMS",
    tip: "Use something that cannot move. Keep close to it.",
    mode: "REPS",
    target: 12,
    quiet: true,
  },
  SHOULDER_TAPS: {
    name: "Shoulder taps",
    muscle: "ARMS",
    tip: "Tap the other shoulder and keep your hips still.",
    mode: "REPS",
    target: 20,
    quiet: true,
  },
  PUNCHES: {
    name: "Punches",
    muscle: "ARMS",
    tip: "Turn your hips and bring each hand back to your chin.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  SUPERMAN: {
    name: "Superman",
    muscle: "BACK",
    tip: "Lift arms and legs a little. Look at the floor.",
    mode: "REPS",
    target: 12,
    quiet: true,
  },
  PULL_UPS: {
    name: "Pull-ups",
    muscle: "BACK",
    tip: "Start from straight arms and pull your chest up.",
    mode: "REPS",
    target: 8,
    quiet: true,
  },
  MOUNTAIN_CLIMBERS: {
    name: "Mountain climbers",
    muscle: "WHOLE_BODY",
    tip: "Hips low, one knee at a time to your chest.",
    mode: "REPS",
    target: 30,
    quiet: false,
  },
  HIGH_KNEES: {
    name: "High knees",
    muscle: "WHOLE_BODY",
    tip: "Knees to hip height, light on your feet.",
    mode: "TIME",
    target: 30,
    quiet: false,
  },
  BURPEES: {
    name: "Burpees",
    muscle: "WHOLE_BODY",
    tip: "Keep your own pace and land softly.",
    mode: "REPS",
    target: 10,
    quiet: false,
  },
  EIGHT_COUNT: {
    name: "8-count",
    muscle: "WHOLE_BODY",
    tip: "Down, back, push down, up, feet out, in, forward, stand.",
    mode: "REPS",
    target: 8,
    quiet: false,
  },
  JUMPING_JACKS: {
    name: "Jumping jacks",
    muscle: "WHOLE_BODY",
    tip: "Arms and legs open together. Stay light.",
    mode: "REPS",
    target: 30,
    quiet: false,
  },
  JUMP_ROPE: {
    name: "Jump rope",
    muscle: "WHOLE_BODY",
    tip: "Small jumps. Turn the rope with your wrists.",
    mode: "TIME",
    target: 60,
    quiet: false,
  },
  RUN: {
    name: "Run",
    muscle: "WHOLE_BODY",
    tip: "Start slowly enough to talk.",
    mode: "STOPWATCH",
    target: null,
    quiet: false,
  },
  SPRINT: {
    name: "Sprint",
    muscle: "WHOLE_BODY",
    tip: "Warm up first, then run as fast as you can.",
    mode: "TIME",
    target: 20,
    quiet: false,
  },
  CHILDS_POSE: {
    name: "Child's pose",
    muscle: "MOBILITY",
    tip: "Sit back on your heels and reach forward.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  CAT_COW: {
    name: "Cat-cow",
    muscle: "MOBILITY",
    tip: "Round your back, then let it sink. Follow your breath.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  HIP_STRETCH: {
    name: "Hip stretch",
    muscle: "MOBILITY",
    tip: "Push your hips forward gently. Change sides halfway.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  HAMSTRING_STRETCH: {
    name: "Hamstring stretch",
    muscle: "MOBILITY",
    tip: "Lean from your hips. Stop before it hurts.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  CHEST_STRETCH: {
    name: "Chest stretch",
    muscle: "MOBILITY",
    tip: "Join your hands behind you and open your chest.",
    mode: "TIME",
    target: 40,
    quiet: true,
  },
  STRETCH: {
    name: "Stretch",
    muscle: "MOBILITY",
    tip: "Move slowly and stop before it hurts.",
    mode: "TIME",
    target: 60,
    quiet: true,
  },
};

const BUILT_IN = Object.keys(EXERCISES) as readonly BuiltInExercise[];

/** Others for the same muscles that the training does not have yet. */
export const swapsFor = (
  exercise: BuiltInExercise,
  inUse: readonly TrainingExercise[],
): readonly BuiltInExercise[] =>
  BUILT_IN.filter(
    (other) =>
      other !== exercise &&
      EXERCISES[other].muscle === EXERCISES[exercise].muscle &&
      !inUse.includes(other),
  );

/** The one a swap offers: tapping it again and again goes through all of them. */
export function nextSwap(
  exercise: TrainingExercise,
  inUse: readonly TrainingExercise[],
): BuiltInExercise | null {
  if (exercise === "CUSTOM" || !EXERCISES[exercise]) return null;
  const others = swapsFor(exercise, inUse);
  const place = BUILT_IN.indexOf(exercise);
  return others.find((other) => BUILT_IN.indexOf(other) > place) ?? others[0] ?? null;
}
