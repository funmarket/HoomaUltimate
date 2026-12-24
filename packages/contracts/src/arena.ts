import { z } from "zod";
import { athletesSportSchema } from "./athletes.js";

export const arenaEnrollmentUpdateSchema = z.object({
  privateConsent: z.literal(true),
  nickname: z.string().trim().max(100).nullable().optional(),
  sports: z
    .array(athletesSportSchema)
    .min(1)
    .max(9)
    .refine((sports) => new Set(sports).size === sports.length, "Choose each sport only once"),
});

export const arenaEnrollmentSchema = z.object({
  enrolled: z.boolean(),
  nickname: z.string().max(100).nullable(),
  sports: z.array(athletesSportSchema).max(9),
  updatedAt: z.string().datetime().nullable(),
});

export type ArenaEnrollmentUpdate = z.infer<typeof arenaEnrollmentUpdateSchema>;
export type ArenaEnrollment = z.infer<typeof arenaEnrollmentSchema>;

export const arenaChallengeRuleSetSchema = z.literal("PUSH_UPS_60_SECONDS_V1");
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
  challengerRepetitions: z.number().int().nonnegative(),
  challengedRepetitions: z.number().int().nonnegative(),
  status: arenaResultProposalStatusSchema,
  respondedByRole: z.enum(["CHALLENGER", "CHALLENGED"]).nullable(),
  createdAt: z.string().datetime(),
  respondedAt: z.string().datetime().nullable(),
});
export const arenaChallengeSchema = z.object({
  id: z.string().min(1),
  sport: athletesSportSchema,
  ruleSet: arenaChallengeRuleSetSchema,
  status: arenaChallengeStatusSchema,
  viewerRole: z.enum(["CHALLENGER", "CHALLENGED"]),
  challenger: arenaChallengeParticipantSchema,
  challenged: arenaChallengeParticipantSchema,
  resultProposals: z.array(arenaResultProposalSchema),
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
  viewerBestRepetitions: z.number().int().nonnegative().nullable(),
  opponentBestRepetitions: z.number().int().nonnegative().nullable(),
  latestViewerRepetitions: z.number().int().nonnegative(),
  latestOpponentRepetitions: z.number().int().nonnegative(),
  latestConfirmedAt: z.string().datetime(),
});
export const arenaChallengeCreateSchema = z.object({
  username: z.string().trim().min(1).max(32),
});
export const arenaResultProposalCreateSchema = z.object({
  challengerRepetitions: z.number().int().min(0).max(2_147_483_647),
  challengedRepetitions: z.number().int().min(0).max(2_147_483_647),
});
export const arenaResultProposalRespondSchema = z.object({
  revision: z.number().int().positive(),
  action: z.enum(["CONFIRM", "DISPUTE"]),
});

export type ArenaChallengeRuleSet = z.infer<typeof arenaChallengeRuleSetSchema>;
export type ArenaChallengeStatus = z.infer<typeof arenaChallengeStatusSchema>;
export type ArenaResultProposalStatus = z.infer<typeof arenaResultProposalStatusSchema>;
export type ArenaChallengeParticipant = z.infer<typeof arenaChallengeParticipantSchema>;
export type ArenaResultProposal = z.infer<typeof arenaResultProposalSchema>;
export type ArenaChallenge = z.infer<typeof arenaChallengeSchema>;
export type ArenaChallengePage = z.infer<typeof arenaChallengePageSchema>;
export type ArenaRivalrySummary = z.infer<typeof arenaRivalrySummarySchema>;
export type ArenaChallengeCreate = z.infer<typeof arenaChallengeCreateSchema>;
export type ArenaResultProposalCreate = z.infer<typeof arenaResultProposalCreateSchema>;
export type ArenaResultProposalRespond = z.infer<typeof arenaResultProposalRespondSchema>;
