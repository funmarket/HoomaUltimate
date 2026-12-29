import { z } from "zod";
import { ATHLETES_SPORTS, athletesSportSchema, type AthletesSport } from "./athletes.js";
import {
  arenaResultProposalSchema,
  arenaResultResolutionSchema,
  arenaScoresSchema,
} from "./arena-result.js";
import { ARENA_RULE_SET_IDS, arenaRules } from "./arena-rules.js";
import { arenaSideSchema, arenaTallySchema } from "./arena-vote.js";

export * from "./arena-result.js";
export * from "./arena-rules.js";

/** Arena is for this age and over (owner decision, 28 December 2026). */
export const ARENA_MIN_AGE = 16;
/** The athlete's own certification that they are old enough, asked each time they put something out. */
const over16 = z.literal(true, { error: "Certify that you are 16 or older" });

export const arenaEnrollmentUpdateSchema = z.object({
  privateConsent: z.literal(true),
  over16,
  nickname: z.string().trim().max(100).nullable().optional(),
  sports: z
    .array(athletesSportSchema)
    .min(1)
    .max(ATHLETES_SPORTS.length)
    .refine((sports) => new Set(sports).size === sports.length, "Choose each sport only once"),
});

export const arenaEnrollmentSchema = z.object({
  enrolled: z.boolean(),
  nickname: z.string().max(100).nullable(),
  sports: z.array(athletesSportSchema).max(ATHLETES_SPORTS.length),
  /** Listed in Gladiators for everyone. */
  shown: z.boolean().default(false),
  /** The Passport photo, when there is one in place of the profile photo. */
  photoUrl: z.string().nullable().default(null),
  updatedAt: z.string().datetime().nullable(),
});

export const arenaEnrollmentShownSchema = z.object({ shown: z.boolean() }).strict();

export type ArenaEnrollmentUpdate = z.infer<typeof arenaEnrollmentUpdateSchema>;
export type ArenaEnrollment = z.infer<typeof arenaEnrollmentSchema>;

/** What anyone may know of an athlete who chose to be shown. */
export const arenaAthleteSchema = z
  .object({
    username: z.string().min(1),
    displayName: z.string().min(1),
    photoUrl: z.string().nullable(),
    nickname: z.string().max(100).nullable(),
    sports: z.array(athletesSportSchema),
    /** The Gladiator card opens this athlete's Passport only when true. */
    passportOpen: z.boolean().optional(),
    /** Whether they show a Gladiator card anyone can open. Always so where cards are listed. */
    cardOpen: z.boolean().optional(),
  })
  .strict();
export const arenaAthletePageSchema = z.object({
  items: z.array(arenaAthleteSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});
export const arenaAthleteQuerySchema = z.object({
  sport: athletesSportSchema.optional(),
  /** Part of a name, a username or the name an athlete uses in Arena. */
  q: z.string().trim().max(60).optional(),
  cursor: z.string().max(512).optional(),
});
/** `top` counts every result, `rising` the last 30 days; `new` has none yet. */
export const arenaRankListSchema = z.enum(["top", "rising", "new"]);
export const arenaRankQuerySchema = z.object({ list: arenaRankListSchema.default("top") });
/** What an athlete did in public challenges whose result is confirmed. */
export const arenaRankSchema = arenaAthleteSchema.extend({
  wins: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  /** Won, of all of them, draws included. Null without a result. */
  winPercent: z.number().int().min(0).max(100).nullable(),
});
export const arenaRanksSchema = z.object({ items: z.array(arenaRankSchema) });
export type ArenaRankList = z.infer<typeof arenaRankListSchema>;
export type ArenaRank = z.infer<typeof arenaRankSchema>;
export type ArenaRanks = z.infer<typeof arenaRanksSchema>;
export type ArenaAthlete = z.infer<typeof arenaAthleteSchema>;
export type ArenaAthleteQuery = z.infer<typeof arenaAthleteQuerySchema>;
export type ArenaAthletePage = z.infer<typeof arenaAthletePageSchema>;

/** Who settles it: everyone watching it live, or the two athletes. */
export const arenaDeciderSchema = z.enum(["CROWD", "ATHLETES"]);
/** PUBLIC shows the two athletes, the challenge and its result. Never the place. */
export const arenaChallengeVisibilitySchema = z.enum(["PRIVATE", "PUBLIC"]);
export const arenaChallengeRuleSetSchema = z.enum(ARENA_RULE_SET_IDS);
export const ARENA_TITLE_MAX = 40;
/** What the athletes call their own challenge; null for every other kind. */
export const arenaTitleSchema = z.string().min(1).max(ARENA_TITLE_MAX).nullable().default(null);
export const arenaChallengeStatusSchema = z.enum([
  "PENDING",
  "ACCEPTED",
  "DECLINED",
  "CANCELLED",
  "EXPIRED",
  "RESULT_PENDING",
  "COMPLETED",
  "DISPUTED",
]);
export const ARENA_RULES_MAX = 10;
/** The longest one rule, or an own way to win, may be. */
export const ARENA_RULE_MAX = 120;
/** What the athletes wrote themselves: their rules, and how a challenge of their own is won. */
const writtenRules = {
  winRule: z.string().nullable().default(null),
  rules: z.array(z.string()).default([]),
};
export const arenaChallengeParticipantSchema = z.object({
  username: z.string().min(1),
  displayName: z.string().min(1),
  photoUrl: z.string().nullable(),
  nickname: z.string().max(100).nullable(),
  enrolled: z.boolean(),
  /** Whether they show a Gladiator card anyone can open. */
  cardOpen: z.boolean().default(false),
});
export const arenaChallengeSchema = z.object({
  id: z.string().min(1),
  sport: athletesSportSchema,
  ruleSet: arenaChallengeRuleSetSchema,
  amount: z.number().int().positive().nullable(),
  title: arenaTitleSchema,
  ...writtenRules,
  startsAt: z.string().datetime(),
  place: z.string().max(120).nullable(),
  status: arenaChallengeStatusSchema,
  visibility: arenaChallengeVisibilitySchema.default("PRIVATE"),
  decidedBy: arenaDeciderSchema,
  viewerRole: arenaSideSchema,
  challenger: arenaChallengeParticipantSchema,
  challenged: arenaChallengeParticipantSchema,
  resultProposals: z.array(arenaResultProposalSchema),
  /** When silence about a score, or about settling it live, ends it without a result. */
  resultDueAt: z.string().datetime().nullable(),
  /** The live time one of them proposed for a score they do not agree on. */
  settle: z.object({ startsAt: z.string().datetime(), proposedByRole: arenaSideSchema }).nullable(),
  /** The viewer's own stream on it. */
  viewerStream: z.enum(["LIVE", "FINISHED"]).nullable(),
  resolution: arenaResultResolutionSchema.nullable(),
  /** Who won, however it was decided. */
  winner: arenaSideSchema.nullable(),
  /** The crowd's count, once it is over. */
  tally: arenaTallySchema.nullable(),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  respondedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
});
export const arenaChallengePageSchema = z.object({
  items: z.array(arenaChallengeSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});
/** Everything decided between the two, in any challenge. */
export const arenaRivalrySummarySchema = z.object({
  meetings: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  /** The best confirmed scores in this same challenge. */
  viewerBestScore: z.number().int().nonnegative().nullable(),
  opponentBestScore: z.number().int().nonnegative().nullable(),
});
/** A challenge both athletes made public. It never says where, and says when only if it is live. */
export const arenaPublicChallengeSchema = z
  .object({
    id: z.string().min(1),
    ruleSet: arenaChallengeRuleSetSchema,
    amount: z.number().int().positive().nullable(),
    title: arenaTitleSchema,
    ...writtenRules,
    decidedBy: arenaDeciderSchema,
    state: z.enum(["ACCEPTED", "COMPLETED"]),
    startsAt: z.string().datetime(),
    challenger: arenaAthleteSchema.omit({ sports: true }),
    challenged: arenaAthleteSchema.omit({ sports: true }),
    resolution: arenaResultResolutionSchema.nullable(),
    /** Null on a completed one is a tie. */
    winner: arenaSideSchema.nullable(),
    /** Only what both athletes confirmed. */
    result: arenaScoresSchema.nullable(),
    tally: arenaTallySchema.nullable(),
  })
  .strict();
export const arenaPublicChallengePageSchema = z.object({
  items: z.array(arenaPublicChallengeSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});
export const arenaPublicChallengeQuerySchema = z.object({
  ruleSet: arenaChallengeRuleSetSchema.optional(),
  /** Agreed and not decided yet, or decided. Both when it is left out. */
  state: z.enum(["ACCEPTED", "COMPLETED"]).optional(),
  cursor: z.string().max(512).optional(),
});
const arenaMeetingFields = {
  startsAt: z.string().datetime(),
  place: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .transform((value) => value || null),
};
/** One line of text, however it was typed. */
export const arenaLineSchema = (max: number) =>
  z
    .string()
    .transform((value) => value.replace(/[\s\p{Cc}]+/gu, " ").trim())
    .pipe(z.string().min(1).max(max));

export const arenaOver16 = over16;

/** What is played, how it is decided and when: the same for every way to find an opponent. */
export const arenaTermsFields = {
  ruleSet: arenaChallengeRuleSetSchema.refine((ruleSet) => !arenaRules(ruleSet).retired, {
    message: "This challenge has new rules. Reload HOOMA and choose it again",
  }),
  amount: z.number().int().positive().nullable(),
  title: arenaLineSchema(ARENA_TITLE_MAX).nullable().default(null),
  winRule: arenaLineSchema(ARENA_RULE_MAX).nullable().default(null),
  rules: z.array(arenaLineSchema(ARENA_RULE_MAX)).max(ARENA_RULES_MAX).default([]),
  decidedBy: arenaDeciderSchema.default("ATHLETES"),
  visibility: arenaChallengeVisibilitySchema.default("PRIVATE"),
  ...arenaMeetingFields,
};
type ArenaTerms = z.infer<z.ZodObject<typeof arenaTermsFields>>;

/** What must fit together in those terms. */
export function checkArenaTerms(terms: ArenaTerms, context: z.RefinementCtx) {
  const { amounts, own, asksGame } = arenaRules(terms.ruleSet);
  const live = terms.decidedBy === "CROWD";
  const refuse = (field: keyof ArenaTerms, message: string) =>
    context.addIssue({ code: "custom", path: [field], message });
  if (live && terms.visibility !== "PUBLIC")
    refuse("visibility", "Everyone can see a challenge the crowd decides");
  const fits = amounts.length
    ? terms.amount !== null && amounts.includes(terms.amount)
    : terms.amount === null;
  if (!fits) refuse("amount", "Choose one of the offered distances or rounds");
  // The title is what the athletes named: their own challenge, or the game they play.
  if ((own || asksGame) !== (terms.title !== null))
    refuse(
      "title",
      own
        ? "Name your challenge"
        : asksGame
          ? "Name the game"
          : "Only your own challenge has a name",
    );
  if (terms.winRule !== null && terms.ruleSet !== "OWN_BEST_V1")
    refuse("winRule", "Your own way to win is for a challenge where the winner is picked");
}

export const arenaChallengeCreateSchema = z
  .object({ username: z.string().trim().min(1).max(32), over16, ...arenaTermsFields })
  .superRefine(checkArenaTerms);
/** The invited athlete's own choice. Saying nothing keeps the challenge between the two. */
export const arenaChallengeAcceptSchema = z.object({
  visibility: arenaChallengeVisibilitySchema.default("PRIVATE"),
});
/** Another time or place for a challenge you received. Sport and amount stay as they were. */
export const arenaChallengeCounterSchema = z.object(arenaMeetingFields);
export type ArenaChallengeRuleSet = z.infer<typeof arenaChallengeRuleSetSchema>;
export type ArenaDecider = z.infer<typeof arenaDeciderSchema>;
export type ArenaChallengeVisibility = z.infer<typeof arenaChallengeVisibilitySchema>;
export type ArenaChallengeStatus = z.infer<typeof arenaChallengeStatusSchema>;
export type ArenaChallengeParticipant = z.infer<typeof arenaChallengeParticipantSchema>;
export type ArenaChallenge = z.infer<typeof arenaChallengeSchema>;
export type ArenaPublicChallenge = z.infer<typeof arenaPublicChallengeSchema>;
export type ArenaPublicChallengePage = z.infer<typeof arenaPublicChallengePageSchema>;
export type ArenaChallengePage = z.infer<typeof arenaChallengePageSchema>;
export type ArenaRivalrySummary = z.infer<typeof arenaRivalrySummarySchema>;
export type ArenaChallengeCreate = z.infer<typeof arenaChallengeCreateSchema>;
export type ArenaChallengeCounter = z.infer<typeof arenaChallengeCounterSchema>;

export type ArenaLeaderboardPerson = {
  username: string;
  displayName: string;
  photoUrl: string | null;
  score: number | null;
  positions: string[];
  team: string | null;
  sports: AthletesSport[];
  athleteHref: "passport" | "profile";
  wins: number;
  losses: number;
  played: number;
};
