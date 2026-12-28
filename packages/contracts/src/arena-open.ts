import { z } from "zod";
import {
  arenaAthleteSchema,
  arenaChallengeRuleSetSchema,
  arenaChallengeVisibilitySchema,
  arenaDeciderSchema,
  arenaRankSchema,
  arenaOver16,
  arenaTermsFields,
  arenaTitleSchema,
  checkArenaTerms,
} from "./arena.js";

/** Who may take a challenge that has no opponent yet: everyone, or whoever was sent its link. */
export const arenaOpenAudienceSchema = z.enum(["EVERYONE", "LINK"]);

const EVERYONE_SEES = { visibility: "PUBLIC" } as const;
export const arenaOpenChallengeCreateSchema = z
  .object({ audience: arenaOpenAudienceSchema, over16: arenaOver16, ...arenaTermsFields })
  // A challenge posted for everyone is public by itself.
  .transform((input) => (input.audience === "EVERYONE" ? { ...input, ...EVERYONE_SEES } : input))
  .superRefine(checkArenaTerms);

/** What anyone who sees it may know. Never the place. */
export const arenaOpenChallengeSchema = z
  .object({
    id: z.string().min(1),
    audience: arenaOpenAudienceSchema,
    ruleSet: arenaChallengeRuleSetSchema,
    amount: z.number().int().positive().nullable(),
    title: arenaTitleSchema,
    winRule: z.string().nullable().default(null),
    rules: z.array(z.string()).default([]),
    decidedBy: arenaDeciderSchema,
    visibility: arenaChallengeVisibilitySchema,
    startsAt: z.string().datetime(),
    challenger: arenaAthleteSchema.omit({ sports: true }),
    /** False once it has its opponent, was taken down, or its time ran out. */
    open: z.boolean(),
    expiresAt: z.string().datetime(),
  })
  .strict();
export const arenaOpenChallengePageSchema = z.object({
  items: z.array(arenaOpenChallengeSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});

/** The same for a member: what it is to them. */
export const arenaOpenChallengeViewSchema = arenaOpenChallengeSchema.extend({
  role: z.enum(["OWNER", "TAKER"]).nullable(),
  /** Only for its owner. */
  place: z.string().max(120).nullable(),
  /** Who wants it, for its owner alone to choose from. */
  takers: z.array(arenaRankSchema),
  /** The challenge it became, for the two athletes in it. */
  challengeId: z.string().min(1).nullable(),
});

/** The member's own open posts, and the ones of others they want. */
export const arenaOwnOpenChallengesSchema = z.object({
  posted: z.array(arenaOpenChallengeSchema.extend({ takerCount: z.number().int().nonnegative() })),
  takenIds: z.array(z.string().min(1)),
});

export const arenaOpenChooseSchema = z
  .object({ username: z.string().trim().min(1).max(32) })
  .strict();

export type ArenaOpenAudience = z.infer<typeof arenaOpenAudienceSchema>;
export type ArenaOpenChallengeCreate = z.infer<typeof arenaOpenChallengeCreateSchema>;
export type ArenaOpenChallenge = z.infer<typeof arenaOpenChallengeSchema>;
export type ArenaOpenChallengePage = z.infer<typeof arenaOpenChallengePageSchema>;
export type ArenaOpenChallengeView = z.infer<typeof arenaOpenChallengeViewSchema>;
export type ArenaOwnOpenChallenges = z.infer<typeof arenaOwnOpenChallengesSchema>;
