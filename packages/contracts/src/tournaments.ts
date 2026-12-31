import { z } from "zod";
import { manualVenueGeography } from "./venue-geography.js";
import { extraTimeRulesInputSchema, extraTimeRulesSchema } from "./officiating.js";
import { footballFormatSchema } from "./football-format.js";
import { isIanaTimeZone } from "./time/iana-time-zone.js";

const TOURNAMENT_MIN_TEAMS = 2;
const TOURNAMENT_MAX_TEAMS = 64;
/** The initial Points League cap (owner-approved): a single round robin of at most 16 Teams. */
export const TOURNAMENT_LEAGUE_MAX_TEAMS = 16;

export const tournamentCompetitionSchema = z.enum(["KNOCKOUT", "LEAGUE"]);

export const tournamentStatusSchema = z.enum([
  "REGISTRATION_OPEN",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);
export const tournamentEntryStatusSchema = z.enum([
  "INVITED",
  "PENDING",
  "ACCEPTED",
  "REJECTED",
  "WITHDRAWN",
]);

export const tournamentVenueSelectionSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("PITCH"), placeId: z.string().min(1).max(100) }).strict(),
  z
    .object({
      kind: z.literal("ADDRESS"),
      address: z.string().trim().min(1).max(240),
      name: z.string().trim().min(1).max(120).optional(),
      ...manualVenueGeography,
    })
    .strict(),
  z.object({ kind: z.literal("COMMUNITY"), communityId: z.string().min(1).max(100) }).strict(),
]);

export const tournamentVenueSchema = z.discriminatedUnion("kind", [
  tournamentVenueSelectionSchema.options[0].extend({
    name: z.string().min(1),
    ...manualVenueGeography,
  }),
  tournamentVenueSelectionSchema.options[1],
  tournamentVenueSelectionSchema.options[2].extend({
    name: z.string().min(1),
    ...manualVenueGeography,
  }),
]);

export type TournamentVenueSelection = z.infer<typeof tournamentVenueSelectionSchema>;
export type TournamentVenue = z.infer<typeof tournamentVenueSchema>;

export const tournamentCreateSchema = z
  .object({
    name: z.string().trim().min(3).max(100),
    venue: tournamentVenueSelectionSchema.optional(),
    description: z.string().trim().min(1).max(1000).optional(),
    format: footballFormatSchema,
    competition: tournamentCompetitionSchema.default("KNOCKOUT"),
    extraTime: extraTimeRulesInputSchema.optional(),
    maxTeams: z.number().int().min(TOURNAMENT_MIN_TEAMS).max(TOURNAMENT_MAX_TEAMS),
    timezone: z.string().min(1).max(100).refine(isIanaTimeZone, "Use a valid IANA time zone"),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.competition === "LEAGUE" && value.extraTime) {
      context.addIssue({
        code: "custom",
        path: ["extraTime"],
        message: "Extra time requires a knockout competition",
      });
    }
    if (value.competition === "LEAGUE" && value.maxTeams > TOURNAMENT_LEAGUE_MAX_TEAMS) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["maxTeams"],
        message: `A league holds at most ${TOURNAMENT_LEAGUE_MAX_TEAMS} Teams`,
      });
    }
  });

export const tournamentEntryCreateSchema = z.object({ teamId: z.string().min(1) }).strict();

export const tournamentEntryDecisionSchema = z
  .object({ decision: z.enum(["ACCEPTED", "REJECTED"]) })
  .strict();

export const tournamentInvitationDecisionSchema = z
  .object({
    decision: z.enum(["ACCEPTED", "REJECTED"]),
    expectedRevision: z.number().int().nonnegative(),
  })
  .strict();

export type TournamentInvitationDecision = z.infer<typeof tournamentInvitationDecisionSchema>;

/** Optional organizer seeding: the accepted entries in seed order. Defaults to registration order. */
export const tournamentStartSchema = z
  .object({
    seedOrder: z.array(z.string().min(1)).max(TOURNAMENT_MAX_TEAMS).optional(),
    /** The fingerprint of the draw the organizer previewed; start refuses if the field has since changed. */
    fieldFingerprint: z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .optional(),
  })
  .strict();

/** A read-only draw preview. Nothing is written; the same seed order and field are what start will draw. */
export const tournamentDrawPreviewSchema = z
  .object({ seedOrder: z.array(z.string().min(1)).max(TOURNAMENT_MAX_TEAMS).optional() })
  .strict();

export const tournamentMatchScheduleSchema = z
  .object({
    scheduledAt: z.string().datetime().nullable().optional(),
    venueLabel: z.string().trim().min(1).max(120).nullable().optional(),
    venue: tournamentVenueSelectionSchema.nullable().optional(),
  })
  .strict()
  .refine(
    (value) =>
      value.scheduledAt !== undefined ||
      value.venueLabel !== undefined ||
      value.venue !== undefined,
    {
      message: "Provide a time, a venue or both",
    },
  )
  .refine((value) => value.venue === undefined || value.venueLabel === undefined, {
    message: "Provide one venue selection",
  });

const scoreSchema = z.number().int().min(0).max(99);

const resultFields = {
  homeScore: scoreSchema,
  awayScore: scoreSchema,
  // Only for a level match: knockout matches must produce a winner.
  homePenalties: scoreSchema.optional(),
  awayPenalties: scoreSchema.optional(),
};

const penaltiesPaired = (value: {
  homePenalties?: number | undefined;
  awayPenalties?: number | undefined;
}) => (value.homePenalties === undefined) === (value.awayPenalties === undefined);

export const tournamentMatchResultSchema = z
  .object(resultFields)
  .strict()
  .refine(penaltiesPaired, { message: "Provide both penalty scores or neither" });

/** An authorized correction of a recorded result; the original record is preserved. */
export const tournamentResultCorrectionSchema = z
  .object({ ...resultFields, reason: z.string().trim().min(3).max(300) })
  .strict()
  .refine(penaltiesPaired, { message: "Provide both penalty scores or neither" });

/** One entry of a match's result history; revision 1 is the original record. */
export const tournamentResultRevisionSchema = z.object({
  revision: z.number().int().min(1),
  homeScore: z.number().int(),
  awayScore: z.number().int(),
  homePenalties: z.number().int().nullable(),
  awayPenalties: z.number().int().nullable(),
  /** Null for a confirmed league draw. */
  winnerEntryId: z.string().min(1).nullable(),
  advancementMethod: z
    .enum(["ADVANCEMENT_BETTER_STATS", "ADVANCEMENT_COIN_TOSS", "ADVANCEMENT_REFEREE_DECISION"])
    .nullable(),
  reason: z.string().nullable(),
  source: z.enum(["MANUAL", "OFFICIAL"]).optional(),
  recordedAt: z.string().datetime(),
});

export const tournamentTeamSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  badgeUrl: z.string().nullable(),
});

export const tournamentEntrySchema = z.object({
  id: z.string().min(1),
  /** Null when the Team is no longer publicly identifiable; the entry and its fixtures remain. */
  team: tournamentTeamSchema.nullable(),
  status: tournamentEntryStatusSchema,
  seed: z.number().int().nullable(),
  createdAt: z.string().datetime(),
});

/** An entry as shown on the tournament page, with what the viewer may do with it. */
export const tournamentEntryViewSchema = tournamentEntrySchema.extend({
  /** Present only for the invited Team's manager while a response is allowed. */
  invitationRevision: z.number().int().nonnegative().optional(),
  /** Whether the viewer may withdraw this entry (their Team's manager, or the organizer). */
  canWithdraw: z.boolean(),
  /** The viewer manages this Team and may freeze its lineup for a fixture (server-derived; not a client role). */
  canManageLineup: z.boolean(),
  /** Whether the viewer may open this accepted entry's coaching board (a Team coach with the capability). */
  canCoach: z.boolean(),
});

export const tournamentMatchSchema = z.object({
  id: z.string().min(1),
  round: z.number().int().min(1),
  position: z.number().int().min(1),
  homeEntryId: z.string().nullable(),
  awayEntryId: z.string().nullable(),
  scheduledAt: z.string().datetime().nullable(),
  venueLabel: z.string().nullable(),
  venue: tournamentVenueSchema.optional(),
  homeScore: z.number().int().nullable(),
  awayScore: z.number().int().nullable(),
  homePenalties: z.number().int().nullable(),
  awayPenalties: z.number().int().nullable(),
  winnerEntryId: z.string().nullable(),
  advancementMethod: z
    .enum(["ADVANCEMENT_BETTER_STATS", "ADVANCEMENT_COIN_TOSS", "ADVANCEMENT_REFEREE_DECISION"])
    .nullable(),
  completedAt: z.string().datetime().nullable(),
  /** How many revisions of the result exist: 0 before a result, 1 original, more once corrected. */
  resultRevisions: z.number().int().min(0),
  /** Source of the effective score; missing legacy evidence is never inferred. */
  resultSource: z.enum(["MANUAL", "OFFICIAL"]).nullable().optional(),
});

export const tournamentDrawPreviewViewSchema = z.object({
  fieldFingerprint: z.string().regex(/^[a-f0-9]{64}$/),
  /** Accepted entries in the seed order start would use: index 0 is seed 1. */
  seeds: z.array(
    z.object({
      entryId: z.string().min(1),
      seed: z.number().int().min(1),
      team: tournamentTeamSchema.nullable(),
    }),
  ),
  /** The bracket as start would create it; a first-round bye has `winnerEntryId` set and no match is played. */
  rounds: z.number().int().min(1),
  matches: z.array(
    z.object({
      round: z.number().int().min(1),
      position: z.number().int().min(1),
      homeEntryId: z.string().nullable(),
      awayEntryId: z.string().nullable(),
      winnerEntryId: z.string().nullable(),
    }),
  ),
  /** Matches that will actually be played: always one fewer than the accepted teams, byes excluded. */
  playedMatches: z.number().int().min(0),
  byes: z.number().int().min(0),
  /** Entries still awaiting a decision; start refuses until none remain. */
  pendingEntries: z.number().int().min(0),
  canStart: z.boolean(),
});

export const tournamentSummarySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().nullable(),
  venue: tournamentVenueSchema.optional(),
  format: footballFormatSchema,
  competition: tournamentCompetitionSchema,
  extraTime: extraTimeRulesSchema.optional(),
  maxTeams: z.number().int(),
  timezone: z.string().min(1),
  status: tournamentStatusSchema,
  acceptedTeams: z.number().int().min(0),
  championEntryId: z.string().nullable(),
  createdAt: z.string().datetime(),
});

/** The Points table of a league: official results only; empty for a knockout. */
export const tournamentStandingSchema = z.object({
  entryId: z.string().min(1),
  rank: z.number().int().min(1),
  played: z.number().int().min(0),
  won: z.number().int().min(0),
  drawn: z.number().int().min(0),
  lost: z.number().int().min(0),
  goalsFor: z.number().int().min(0),
  goalsAgainst: z.number().int().min(0),
  goalDifference: z.number().int(),
  points: z.number().int().min(0),
});

export const tournamentDetailSchema = tournamentSummarySchema.extend({
  isOrganizer: z.boolean(),
  entries: z.array(tournamentEntryViewSchema),
  matches: z.array(tournamentMatchSchema),
  standings: z.array(tournamentStandingSchema),
});

export const tournamentListQuerySchema = z.object({
  status: tournamentStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).optional(),
});

export type TournamentCreate = z.input<typeof tournamentCreateSchema>;
export type TournamentStanding = z.infer<typeof tournamentStandingSchema>;
export type TournamentEntryDecision = z.infer<typeof tournamentEntryDecisionSchema>;
export type TournamentStart = z.infer<typeof tournamentStartSchema>;
export type TournamentDrawPreviewInput = z.infer<typeof tournamentDrawPreviewSchema>;
export type TournamentDrawPreview = z.infer<typeof tournamentDrawPreviewViewSchema>;
export type TournamentMatchSchedule = z.infer<typeof tournamentMatchScheduleSchema>;
export type TournamentMatchResult = z.infer<typeof tournamentMatchResultSchema>;
export type TournamentResultCorrection = z.infer<typeof tournamentResultCorrectionSchema>;
export type TournamentResultRevision = z.infer<typeof tournamentResultRevisionSchema>;
export type TournamentListQuery = z.infer<typeof tournamentListQuerySchema>;
export type TournamentEntry = z.infer<typeof tournamentEntrySchema>;
export type TournamentEntryView = z.infer<typeof tournamentEntryViewSchema>;
export type TournamentMatch = z.infer<typeof tournamentMatchSchema>;
export type TournamentSummary = z.infer<typeof tournamentSummarySchema>;
export type TournamentDetail = z.infer<typeof tournamentDetailSchema>;

/** One fixture from a coach's point of view: the entry's side against its opponent, never another side's private facts. */
export const tournamentCoachingFixtureSchema = z.object({
  matchId: z.string().min(1),
  round: z.number().int().min(1),
  position: z.number().int().min(1),
  scheduledAt: z.string().datetime().nullable(),
  venueLabel: z.string().nullable(),
  /** Null while the opponent is still to be decided by an earlier fixture. */
  opponent: tournamentTeamSchema.nullable(),
  /** The entry's own score and the opponent's, from its side; null for a fixture not yet played. */
  scoreFor: z.number().int().nullable(),
  scoreAgainst: z.number().int().nullable(),
  penaltiesFor: z.number().int().nullable(),
  penaltiesAgainst: z.number().int().nullable(),
  outcome: z.enum(["WON", "LOST"]).nullable(),
});

/** The coaching board of one accepted entry: real official facts of this competition, nothing invented. */
export const tournamentCoachingBoardSchema = z.object({
  tournament: tournamentSummarySchema,
  /** The bracket depth, so round names (Final, Semifinals, ...) match the tournament page. */
  totalRounds: z.number().int().min(1),
  entry: tournamentEntrySchema,
  /** The earliest fixture not yet played and not a bye; null when none remains. */
  nextFixture: tournamentCoachingFixtureSchema.nullable(),
  /** Played fixtures, most recent round first. */
  results: z.array(tournamentCoachingFixtureSchema),
});
export type TournamentCoachingBoard = z.infer<typeof tournamentCoachingBoardSchema>;

/** One accepted competition of a Team, as its coach sees the archive: official counts only. */
export const tournamentTeamHistoryItemSchema = z.object({
  tournamentId: z.string().min(1),
  name: z.string().min(1),
  format: tournamentSummarySchema.shape.format,
  status: tournamentStatusSchema,
  createdAt: z.string().datetime(),
  entryId: z.string().min(1),
  /** Played fixtures of this entry, and how many of them it won. Byes are not counted. */
  played: z.number().int().min(0),
  wins: z.number().int().min(0),
});
export const tournamentTeamHistorySchema = z.object({
  items: z.array(tournamentTeamHistoryItemSchema),
});
export type TournamentTeamHistory = z.infer<typeof tournamentTeamHistorySchema>;
export type TournamentCoachingFixture = z.infer<typeof tournamentCoachingFixtureSchema>;

/**
 * A Team's frozen lineup for one fixture: starters and substitutes, drawn only from the Team's active members.
 * Written once before kickoff; Team roster changes afterwards cannot change it.
 */
export const tournamentLineupFreezeSchema = z
  .object({
    starterUserIds: z.array(z.string().min(1).max(64)).min(1).max(40),
    benchUserIds: z.array(z.string().min(1).max(64)).max(40),
  })
  .strict()
  .superRefine((value, ctx) => {
    const all = [...value.starterUserIds, ...value.benchUserIds];
    if (new Set(all).size !== all.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A player can appear only once in the lineup",
      });
    }
  });

export type TournamentLineupFreeze = z.infer<typeof tournamentLineupFreezeSchema>;

/** Null means no lineup has been frozen for this fixture side. */
export const tournamentFrozenLineupSchema = tournamentLineupFreezeSchema.nullable();
export type TournamentFrozenLineup = z.infer<typeof tournamentFrozenLineupSchema>;

/** A fact confirmed from an official report, projected to the person it belongs to (T08). */
export const confirmedFactSchema = z.object({
  tournamentId: z.string(),
  tournamentMatchId: z.string(),
  round: z.number().int().min(1),
  role: z.enum(["PLAYER", "REFEREE"]),
  teamEntryId: z.string().nullable(),
  appearance: z.boolean(),
  goals: z.number().int().nonnegative(),
  assists: z.number().int().nonnegative().optional(),
  playingSeconds: z.number().int().nonnegative().nullable().optional(),
  yellowCards: z.number().int().nonnegative(),
  redCards: z.number().int().nonnegative(),
  /** Confirmed fouls for this person in this fixture. A fact row exists only for a confirmed report, so an absent row is untracked, never zero. */
  fouls: z.number().int().nonnegative(),
  confirmedAt: z.coerce.date(),
});
export type ConfirmedFact = z.infer<typeof confirmedFactSchema>;
export const confirmedFactListSchema = z.object({ items: z.array(confirmedFactSchema) });

/**
 * The coach- and organizer-facing team statistics of one fixture. `tracked` is fixture-level: a fixture is tracked only
 * when its official report is confirmed. A player with no row in a tracked fixture did not feature in the confirmed
 * lineup; a row with fouls 0 is a confirmed zero.
 */
export const teamFactsSchema = z.object({
  tournamentId: z.string(),
  tournamentMatchId: z.string(),
  tracked: z.boolean(),
  live: z.boolean().optional(),
  players: z.array(
    z.object({
      userId: z.string(),
      teamEntryId: z.string().nullable(),
      appearance: z.boolean(),
      goals: z.number().int().nonnegative(),
      assists: z.number().int().nonnegative().optional(),
      playingSeconds: z.number().int().nonnegative().nullable().optional(),
      yellowCards: z.number().int().nonnegative(),
      redCards: z.number().int().nonnegative(),
      fouls: z.number().int().nonnegative(),
    }),
  ),
});
export type TournamentTeamFacts = z.infer<typeof teamFactsSchema>;

/**
 * Viewer-safe fixture aggregate. Null means the source did not track that side/metric;
 * it must never be rendered as a zero. No individual player identities are projected.
 */
export const tournamentViewerTeamStatsSchema = z.object({
  tournamentId: z.string(),
  tournamentMatchId: z.string(),
  tracked: z.boolean(),
  live: z.boolean(),
  // Null/absent is untracked, an empty list is a tracked fixture without recorded events.
  events: z
    .array(
      z
        .object({
          id: z.string(),
          kind: z.enum(["GOAL", "FOUL", "CARD", "SUB"]),
          side: z.enum(["HOME", "AWAY"]).nullable(),
          cardKind: z.enum(["WARNING", "YELLOW", "RED"]).nullable(),
          clockSeconds: z.number().int().nonnegative(),
          periodNumber: z.number().int().nonnegative(),
        })
        .strict(),
    )
    .nullable()
    .optional(),
  home: z
    .object({
      appearances: z.number().int().nonnegative(),
      goals: z.number().int().nonnegative(),
      assists: z.number().int().nonnegative().nullable(),
      yellowCards: z.number().int().nonnegative(),
      redCards: z.number().int().nonnegative(),
      fouls: z.number().int().nonnegative(),
      substitutions: z.number().int().nonnegative().nullable(),
    })
    .nullable(),
  away: z
    .object({
      appearances: z.number().int().nonnegative(),
      goals: z.number().int().nonnegative(),
      assists: z.number().int().nonnegative().nullable(),
      yellowCards: z.number().int().nonnegative(),
      redCards: z.number().int().nonnegative(),
      fouls: z.number().int().nonnegative(),
      substitutions: z.number().int().nonnegative().nullable(),
    })
    .nullable(),
});
export type TournamentViewerTeamStats = z.infer<typeof tournamentViewerTeamStatsSchema>;

/**
 * The single knockout topology, shared by the server (which advances winners) and the client (which draws the
 * connections). The winner of (round, position) goes to (round + 1, ceil(position / 2)), as the home side when the
 * position is odd. Nothing here decides a result; it only says where a recorded winner goes.
 */
export interface KnockoutSlot {
  readonly round: number;
  readonly position: number;
  readonly side: "home" | "away";
}

export function knockoutAdvancement(
  round: number,
  position: number,
  totalRounds: number,
): KnockoutSlot | null {
  if (round >= totalRounds) return null;
  return {
    round: round + 1,
    position: Math.ceil(position / 2),
    side: position % 2 === 1 ? "home" : "away",
  };
}

/** The match whose winner fills a side of (round, position), or null in the first round. */
export function knockoutFeeder(
  round: number,
  position: number,
  side: "home" | "away",
): { readonly round: number; readonly position: number } | null {
  if (round <= 1) return null;
  return { round: round - 1, position: side === "home" ? position * 2 - 1 : position * 2 };
}
