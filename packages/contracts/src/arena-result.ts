import { z } from "zod";
import { arenaSideSchema } from "./arena-vote.js";

export const arenaResultProposalStatusSchema = z.enum([
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "DISPUTED",
  "SUPERSEDED",
]);

/** How a challenge ended. The last three are how past ones did, and are no longer written. */
export const arenaResultResolutionSchema = z.enum([
  "MATCHED_REPORTS",
  "CROWD_VOTE",
  "NO_SHOW",
  "NO_RESULT",
  "SINGLE_REPORT_TIMEOUT",
  "ADMIN_ACCEPTED_REPORT",
  "ADMIN_VOID",
]);

const score = z.number().int().min(0).max(2_147_483_647);
/** The score one athlete writes for both; the other confirms or refuses it. */
export const arenaScoresSchema = z
  .object({ challengerScore: score, challengedScore: score })
  .strict();

export const arenaResultProposalSchema = arenaScoresSchema.extend({
  id: z.string().min(1),
  revision: z.number().int().positive(),
  submittedByRole: arenaSideSchema,
  status: arenaResultProposalStatusSchema,
  createdAt: z.string().datetime(),
});

/** The exact score the answer is about, so a corrected one is never confirmed unseen. */
export const arenaResultAnswerSchema = z
  .object({ revision: z.number().int().positive(), correct: z.boolean() })
  .strict();

/** After the start, a score nobody sent in this long means the challenge never happened. */
export const ARENA_SCORE_WITHIN_MS = 24 * 60 * 60 * 1000;

/** When a score both athletes do not agree on is settled live. */
export const arenaSettleSchema = z.object({ startsAt: z.string().datetime() }).strict();

export type ArenaScores = z.infer<typeof arenaScoresSchema>;
export type ArenaResultProposal = z.infer<typeof arenaResultProposalSchema>;
export type ArenaResultProposalStatus = z.infer<typeof arenaResultProposalStatusSchema>;
export type ArenaResultResolution = z.infer<typeof arenaResultResolutionSchema>;
export type ArenaResultAnswer = z.infer<typeof arenaResultAnswerSchema>;
