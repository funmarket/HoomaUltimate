import { z } from "zod";

/** Built-in exercises. CUSTOM carries the athlete's own name. */
export const trainingExerciseSchema = z.enum([
  "PUSH_UPS",
  "SQUATS",
  "PLANK",
  "SIT_UPS",
  "BURPEES",
  "PULL_UPS",
  "LUNGES",
  "JUMPING_JACKS",
  "MOUNTAIN_CLIMBERS",
  "JUMP_ROPE",
  "RUN",
  "SPRINT",
  "STRETCH",
  "GLUTE_BRIDGE",
  "LEG_RAISES",
  "HIGH_KNEES",
  "DONKEY_KICKS",
  "SUPERMAN",
  "BENCH_DIPS",
  "V_UPS",
  "EIGHT_COUNT",
  "SIDE_PLANK",
  "REVERSE_CRUNCHES",
  "BICYCLE_CRUNCHES",
  "FLUTTER_KICKS",
  "SIDE_LEG_RAISES",
  "CLOSE_PUSH_UPS",
  "KNEE_PUSH_UPS",
  "SHOULDER_TAPS",
  "REVERSE_LUNGES",
  "WALL_SIT",
  "CALF_RAISES",
  "PUNCHES",
  "SQUAT_JUMPS",
  "RUSSIAN_TWISTS",
  "CHILDS_POSE",
  "CAT_COW",
  "HIP_STRETCH",
  "HAMSTRING_STRETCH",
  "CHEST_STRETCH",
  "CUSTOM",
]);
/** Counted by tapping, counted down from a time, or timed with no target. */
export const trainingModeSchema = z.enum(["REPS", "TIME", "STOPWATCH"]);

export const TRAINING_LIMITS = {
  items: 12,
  rounds: 20,
  reps: 500,
  minSeconds: 5,
  maxSeconds: 3600,
  restSeconds: 600,
  nameLength: 40,
  sets: 30,
  sessions: 365,
} as const;

const nameSchema = z.string().trim().min(1).max(TRAINING_LIMITS.nameLength);

export const trainingItemSchema = z
  .object({
    exercise: trainingExerciseSchema,
    name: nameSchema.nullable(),
    mode: trainingModeSchema,
    /** Repetitions or seconds; a stopwatch has none. */
    target: z.number().int().nullable(),
  })
  .superRefine(({ exercise, name, mode, target }, context) => {
    if ((exercise === "CUSTOM") !== (name !== null))
      context.addIssue({
        code: "custom",
        path: ["name"],
        message: "Only your own exercise has a name",
      });
    const [min, max] =
      mode === "REPS"
        ? [1, TRAINING_LIMITS.reps]
        : [TRAINING_LIMITS.minSeconds, TRAINING_LIMITS.maxSeconds];
    if (mode === "STOPWATCH" ? target !== null : target === null || target < min || target > max)
      context.addIssue({ code: "custom", path: ["target"], message: "Choose a valid target" });
  });

const itemsSchema = z.array(trainingItemSchema).min(1).max(TRAINING_LIMITS.items);
const roundsSchema = z.number().int().min(1).max(TRAINING_LIMITS.rounds);

export const trainingSetInputSchema = z.object({
  name: nameSchema,
  items: itemsSchema,
  rounds: roundsSchema,
  restSeconds: z.number().int().min(0).max(TRAINING_LIMITS.restSeconds),
});
export const trainingSetSchema = trainingSetInputSchema.extend({
  id: z.string().uuid(),
  updatedAt: z.string().datetime(),
});
export const trainingSetListSchema = z.object({ items: z.array(trainingSetSchema) });

export const trainingResultSchema = z.object({
  itemIndex: z.number().int().min(0),
  round: z.number().int().min(0),
  /** Repetitions done or whole seconds trained. */
  value: z.number().int().min(0).max(86_400),
  /** Outdoor runs only. Totals, never the route: that stays on the athlete's phone. */
  distanceMeters: z.number().int().min(0).max(500_000).optional(),
  /** Seconds taken for each whole kilometre, in order. */
  splitSeconds: z.array(z.number().int().min(1).max(86_400)).max(100).optional(),
});

const sessionFields = z.object({
  /** What was trained, copied at the time: a later edit of the set never changes history. */
  name: nameSchema,
  items: itemsSchema,
  rounds: roundsSchema,
  startedAt: z.string().datetime(),
  endedAt: z.string().datetime(),
  results: z
    .array(trainingResultSchema)
    .min(1)
    .max(TRAINING_LIMITS.items * TRAINING_LIMITS.rounds),
});

export const trainingSessionCreateSchema = sessionFields
  .extend({ idempotencyKey: z.string().uuid() })
  .refine(
    ({ items, rounds, results }) =>
      results.every(({ itemIndex, round }) => itemIndex < items.length && round < rounds) &&
      new Set(results.map(({ itemIndex, round }) => `${itemIndex}:${round}`)).size ===
        results.length,
    { path: ["results"], message: "Results do not match this training" },
  );
export const trainingSessionSchema = sessionFields.extend({ id: z.string().min(1) });
export const trainingSessionPageSchema = z.object({
  items: z.array(trainingSessionSchema),
  nextCursor: z.string().nullable(),
});

export type TrainingExercise = z.infer<typeof trainingExerciseSchema>;
export type TrainingMode = z.infer<typeof trainingModeSchema>;
export type TrainingItem = z.infer<typeof trainingItemSchema>;
export type TrainingSetInput = z.infer<typeof trainingSetInputSchema>;
export type TrainingSet = z.infer<typeof trainingSetSchema>;
export type TrainingSetList = z.infer<typeof trainingSetListSchema>;
export type TrainingResult = z.infer<typeof trainingResultSchema>;
export type TrainingSessionCreate = z.infer<typeof trainingSessionCreateSchema>;
export type TrainingSession = z.infer<typeof trainingSessionSchema>;
export type TrainingSessionPage = z.infer<typeof trainingSessionPageSchema>;
