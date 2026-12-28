import { z } from "zod";
import { arenaAthleteSchema, arenaLineSchema } from "./arena.js";
import { arenaStreamProviderSchema } from "./arena-live.js";

/** What one athlete does live without an opponent. Nobody votes and nothing is won. */
export const ARENA_SOLO_KINDS = ["TRAINING", "LESSON", "ADVICE", "JAM_CYPHER", "OTHER"] as const;
export const arenaSoloKindSchema = z.enum(ARENA_SOLO_KINDS);
export const ARENA_SOLO_NAME_MAX = 60;

export const arenaSoloLiveCreateSchema = z
  .object({
    kind: arenaSoloKindSchema,
    name: arenaLineSchema(ARENA_SOLO_NAME_MAX),
    link: z.string().max(300),
  })
  .strict();

const athlete = arenaAthleteSchema.omit({ sports: true });
const soloLive = z
  .object({
    id: z.string().min(1),
    kind: arenaSoloKindSchema,
    name: z.string().min(1).max(ARENA_SOLO_NAME_MAX),
    athlete,
    startedAt: z.string().datetime(),
    live: z.boolean(),
  })
  .strict();

export const arenaSoloLiveSchema = soloLive.extend({
  /** Null once it is over. */
  stream: z
    .object({ provider: arenaStreamProviderSchema, ref: z.string().min(1).max(64) })
    .strict()
    .nullable(),
  /** Who stepped into a Jam Cypher; empty for every other kind. */
  circle: z.array(athlete),
});
export const arenaSoloLiveListSchema = z.object({ items: z.array(soloLive) }).strict();
/** The member's own live right now. */
export const arenaOwnSoloLiveSchema = z.object({ live: arenaSoloLiveSchema.nullable() }).strict();

export type ArenaSoloKind = z.infer<typeof arenaSoloKindSchema>;
export type ArenaSoloLiveCreate = z.infer<typeof arenaSoloLiveCreateSchema>;
export type ArenaSoloLive = z.infer<typeof arenaSoloLiveSchema>;
export type ArenaSoloLiveList = z.infer<typeof arenaSoloLiveListSchema>;
export type ArenaOwnSoloLive = z.infer<typeof arenaOwnSoloLiveSchema>;
