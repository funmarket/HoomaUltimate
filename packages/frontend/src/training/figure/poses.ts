import type { TrainingExercise } from "@hooma/contracts/training";
import type { TrainingPerson } from "../routines";

type Poses = Partial<Record<TrainingExercise, readonly string[]>>;

/**
 * One picture for a hold or a clear moment, more for a movement, in the order they are done. Both
 * people have the same pictures. An exercise that is not here is shown by its name and tip only.
 */
const POSES: Poses = {
  SQUATS: ["stand", "squat-down"],
  LUNGES: ["stand", "lunge-down"],
  REVERSE_LUNGES: ["stand", "lunge-down"],
  WALL_SIT: ["wall-sit"],
  CALF_RAISES: ["stand", "calf-up"],
  SQUAT_JUMPS: ["squat-down", "jump-up"],
  GLUTE_BRIDGE: ["bridge-down", "bridge-up"],
  DONKEY_KICKS: ["donkey-start", "donkey-kick"],
  SIDE_LEG_RAISES: ["sideleg-down", "sideleg-up"],
  PLANK: ["plank-elbows"],
  SIDE_PLANK: ["side-plank"],
  SIT_UPS: ["situp-down", "situp-up"],
  REVERSE_CRUNCHES: ["revcrunch-start", "revcrunch-up"],
  BICYCLE_CRUNCHES: ["bicycle-near", "bicycle-far"],
  RUSSIAN_TWISTS: ["twist-near", "twist-far"],
  LEG_RAISES: ["legraise-down", "legraise-up"],
  V_UPS: ["vup-start", "vup-up"],
  // One picture: the two bench pictures drew the bench at different heights.
  BENCH_DIPS: ["dips-down"],
  CHILDS_POSE: ["child-pose"],
  CAT_COW: ["cat", "cow"],
  HIP_STRETCH: ["hip-stretch"],
  HAMSTRING_STRETCH: ["hamstring-stretch"],
  CHEST_STRETCH: ["chest-stretch"],
  HIGH_KNEES: ["highknees-near", "highknees-far"],
  PUSH_UPS: ["pushup-up", "pushup-down"],
  KNEE_PUSH_UPS: ["kneepushup-up", "kneepushup-down"],
  CLOSE_PUSH_UPS: ["pushup-up", "pushup-down"],
  SHOULDER_TAPS: ["tap-start", "shoulder-tap"],
  PUNCHES: ["punch-guard", "punch-out"],
  SUPERMAN: ["superman-down", "superman-up"],
  BURPEES: ["stand", "crouch-hands", "pushup-up", "crouch-hands", "jump-up"],
  EIGHT_COUNT: [
    "crouch-hands",
    "pushup-up",
    "pushup-down",
    "pushup-up",
    "plank-feet-apart",
    "pushup-up",
    "crouch-hands",
    "stand",
  ],
  FLUTTER_KICKS: ["flutter-near", "flutter-far"],
  MOUNTAIN_CLIMBERS: ["tap-start", "climber-knee-in"],
  JUMPING_JACKS: ["jack-in", "jack-out"],
};

/** Standing pictures are square; the others keep only the lower half. Both share one floor. */
const STANDING =
  /-(stand|squat-down|lunge-down|wall-sit|calf-up|jump-up|punch-|highknees-|jack-|dips-|hip-stretch|chest-stretch)/;

/** The picture files of an exercise. A changed picture needs a new name: phones keep the old one. */
export const posesOf = (exercise: TrainingExercise, person: TrainingPerson): readonly string[] =>
  (POSES[exercise] ?? []).map((pose) => `/training/${person.toLowerCase()}-${pose}.webp`);

export const isStanding = (poses: readonly string[]): boolean =>
  poses.some((pose) => STANDING.test(pose));

/** Fetches the pictures of a training early, so they are there after the signal is lost. */
export function fetchPoses(
  items: readonly { readonly exercise: TrainingExercise }[],
  person: TrainingPerson,
): void {
  for (const pose of new Set(items.flatMap(({ exercise }) => posesOf(exercise, person))))
    document.createElement("img").src = pose;
}
