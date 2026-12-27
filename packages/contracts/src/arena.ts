import { z } from "zod";
import { ATHLETES_SPORTS, athletesSportSchema } from "./athletes.js";
import { ARENA_RULE_SET_IDS, arenaRules } from "./arena-rules.js";

export * from "./arena-rules.js";

export const arenaEnrollmentUpdateSchema = z.object({
  privateConsent: z.literal(true),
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

/** PUBLIC shows the two athletes, the challenge and its result. Never the time or place. */
export const arenaChallengeVisibilitySchema = z.enum(["PRIVATE", "PUBLIC"]);
export const arenaChallengeRuleSetSchema = z.enum(ARENA_RULE_SET_IDS);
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
export const arenaResultProposalStatusSchema = z.enum([
  "PENDING_CONFIRMATION",
  "CONFIRMED",
  "DISPUTED",
  "SUPERSEDED",
]);
export const arenaResultResolutionSchema = z.enum([
  "MATCHED_REPORTS",
  "SINGLE_REPORT_TIMEOUT",
  "CROWD_VOTE",
  "ADMIN_ACCEPTED_REPORT",
  "ADMIN_VOID",
]);
export const arenaChallengeParticipantSchema = z.object({
  username: z.string().min(1),
  displayName: z.string().min(1),
  photoUrl: z.string().nullable(),
  nickname: z.string().max(100).nullable(),
  enrolled: z.boolean(),
});
export const arenaResultProposalSchema = z.object({
  id: z.string().min(1),
  revision: z.number().int().positive(),
  submittedByRole: z.enum(["CHALLENGER", "CHALLENGED"]),
  challengerScore: z.number().int().nonnegative(),
  challengedScore: z.number().int().nonnegative(),
  status: arenaResultProposalStatusSchema,
  respondedByRole: z.enum(["CHALLENGER", "CHALLENGED"]).nullable(),
  createdAt: z.string().datetime(),
  respondedAt: z.string().datetime().nullable(),
});
export const arenaChallengeSchema = z.object({
  id: z.string().min(1),
  sport: athletesSportSchema,
  ruleSet: arenaChallengeRuleSetSchema,
  amount: z.number().int().positive().nullable(),
  startsAt: z.string().datetime().nullable(),
  place: z.string().max(120).nullable(),
  status: arenaChallengeStatusSchema,
  visibility: arenaChallengeVisibilitySchema.default("PRIVATE"),
  viewerRole: z.enum(["CHALLENGER", "CHALLENGED"]),
  challenger: arenaChallengeParticipantSchema,
  challenged: arenaChallengeParticipantSchema,
  resultProposals: z.array(arenaResultProposalSchema),
  /** While one report waits for the other: when it starts to count on its own. */
  resultDueAt: z.string().datetime().nullable().default(null),
  resolution: arenaResultResolutionSchema.nullable().default(null),
  /** A live vote is running or waiting to be counted, so no result is reported by hand. */
  liveVotePending: z.boolean().default(false),
  crowdWinner: z.enum(["CHALLENGER", "CHALLENGED"]).nullable().default(null),
  createdAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  respondedAt: z.string().datetime().nullable(),
  cancelledAt: z.string().datetime().nullable(),
});
export const arenaChallengePageSchema = z.object({
  items: z.array(arenaChallengeSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});
export const arenaRivalrySummarySchema = z.object({
  meetings: z.number().int().nonnegative(),
  wins: z.number().int().nonnegative(),
  draws: z.number().int().nonnegative(),
  losses: z.number().int().nonnegative(),
  viewerBestScore: z.number().int().nonnegative().nullable(),
  opponentBestScore: z.number().int().nonnegative().nullable(),
  latestViewerScore: z.number().int().nonnegative(),
  latestOpponentScore: z.number().int().nonnegative(),
  latestConfirmedAt: z.string().datetime(),
});
/** A challenge both athletes made public. It never says when or where. */
export const arenaPublicChallengeSchema = z
  .object({
    id: z.string().min(1),
    crowdWinner: z.enum(["CHALLENGER", "CHALLENGED"]).nullable(),
    ruleSet: arenaChallengeRuleSetSchema,
    amount: z.number().int().positive().nullable(),
    state: z.enum(["ACCEPTED", "COMPLETED"]),
    challenger: arenaAthleteSchema.omit({ sports: true }),
    challenged: arenaAthleteSchema.omit({ sports: true }),
    /** Only what both athletes confirmed. */
    result: z
      .object({
        challengerScore: z.number().int().nonnegative(),
        challengedScore: z.number().int().nonnegative(),
      })
      .strict()
      .nullable(),
  })
  .strict();
export const arenaPublicChallengePageSchema = z.object({
  items: z.array(arenaPublicChallengeSchema),
  nextCursor: z.string().min(1).max(512).nullable(),
});
export const arenaPublicChallengeQuerySchema = z.object({
  ruleSet: arenaChallengeRuleSetSchema.optional(),
  cursor: z.string().max(512).optional(),
});
const arenaMeetingFields = {
  startsAt: z.string().datetime().nullable(),
  place: z
    .string()
    .trim()
    .max(120)
    .nullable()
    .transform((value) => value || null),
};
export const arenaChallengeCreateSchema = z
  .object({
    username: z.string().trim().min(1).max(32),
    ruleSet: arenaChallengeRuleSetSchema,
    amount: z.number().int().positive().nullable(),
    visibility: arenaChallengeVisibilitySchema.default("PRIVATE"),
    ...arenaMeetingFields,
  })
  .refine(
    ({ ruleSet, amount }) => {
      const { amounts } = arenaRules(ruleSet);
      return amounts.length ? amount !== null && amounts.includes(amount) : amount === null;
    },
    { path: ["amount"], message: "Choose one of the offered distances or rounds" },
  );
/** The invited athlete's own choice. Saying nothing keeps the challenge between the two. */
export const arenaChallengeAcceptSchema = z.object({
  visibility: arenaChallengeVisibilitySchema.default("PRIVATE"),
});
/** Another time or place for a challenge you received. Sport and amount stay as they were. */
export const arenaChallengeCounterSchema = z
  .object(arenaMeetingFields)
  .refine(({ startsAt, place }) => startsAt !== null || place !== null, {
    message: "Suggest a time or a place",
  });
/** One athlete's report of how it ended. The photo travels as the request body. */
export const arenaResultProposalCreateSchema = z.object({
  challengerScore: z.coerce.number().int().min(0).max(2_147_483_647),
  challengedScore: z.coerce.number().int().min(0).max(2_147_483_647),
});
export const arenaDisputeSchema = z.object({
  challengeId: z.string().min(1),
  ruleSet: arenaChallengeRuleSetSchema,
  amount: z.number().int().positive().nullable(),
  challenger: arenaChallengeParticipantSchema.pick({ username: true, displayName: true }),
  challenged: arenaChallengeParticipantSchema.pick({ username: true, displayName: true }),
  reports: z.array(
    z.object({
      revision: z.number().int().positive(),
      submittedByRole: z.enum(["CHALLENGER", "CHALLENGED"]),
      challengerScore: z.number().int().nonnegative(),
      challengedScore: z.number().int().nonnegative(),
      hasPhoto: z.boolean(),
    }),
  ),
});
export const arenaDisputeListSchema = z.object({ items: z.array(arenaDisputeSchema) });
const moderatorNotes = z.string().trim().min(1).max(2000);
export const arenaDisputeResolutionSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("ACCEPT_REPORT"),
    revision: z.number().int().positive(),
    moderatorNotes,
  }),
  z.object({ decision: z.literal("VOID"), moderatorNotes }),
]);

export type ArenaChallengeRuleSet = z.infer<typeof arenaChallengeRuleSetSchema>;
export type ArenaChallengeVisibility = z.infer<typeof arenaChallengeVisibilitySchema>;
export type ArenaChallengeStatus = z.infer<typeof arenaChallengeStatusSchema>;
export type ArenaResultProposalStatus = z.infer<typeof arenaResultProposalStatusSchema>;
export type ArenaChallengeParticipant = z.infer<typeof arenaChallengeParticipantSchema>;
export type ArenaResultProposal = z.infer<typeof arenaResultProposalSchema>;
export type ArenaChallenge = z.infer<typeof arenaChallengeSchema>;
export type ArenaPublicChallenge = z.infer<typeof arenaPublicChallengeSchema>;
export type ArenaPublicChallengePage = z.infer<typeof arenaPublicChallengePageSchema>;
export type ArenaChallengePage = z.infer<typeof arenaChallengePageSchema>;
export type ArenaRivalrySummary = z.infer<typeof arenaRivalrySummarySchema>;
export type ArenaChallengeCreate = z.infer<typeof arenaChallengeCreateSchema>;
export type ArenaChallengeCounter = z.infer<typeof arenaChallengeCounterSchema>;
export type ArenaResultProposalCreate = z.infer<typeof arenaResultProposalCreateSchema>;
export type ArenaResultResolution = z.infer<typeof arenaResultResolutionSchema>;
export type ArenaDispute = z.infer<typeof arenaDisputeSchema>;
export type ArenaDisputeList = z.infer<typeof arenaDisputeListSchema>;
export type ArenaDisputeResolution = z.infer<typeof arenaDisputeResolutionSchema>;
