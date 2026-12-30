import { z } from "zod";
import { countryCodeSchema } from "./countries.js";
import type { ArenaStreamLink } from "./arena-live.js";
import { FOOTBALL_FORMAT_PLAYER_COUNTS, footballFormatSchema } from "./football-format.js";
import { teamFormationSchema, teamLineupSlotSchema } from "./teams.js";

export const teamGameSideSchema = z.enum(["HOME", "AWAY"]);
export type TeamGameSide = z.infer<typeof teamGameSideSchema>;

export const teamGameFormationSlotSchema = teamLineupSlotSchema
  .omit({ teamPlayerId: true })
  .extend({ participantId: z.string().min(1).optional().nullable() });

/** A game-scoped formation for one side: starters in slots, substitutes ordered on the bench. */
export const teamGameFormationSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    formation: teamFormationSchema,
    matchFormat: footballFormatSchema,
    published: z.boolean().default(false),
    slots: z.array(teamGameFormationSlotSchema).min(1).max(30),
    bench: z.array(z.string().min(1)).max(30).default([]),
  })
  .superRefine((input, context) => {
    const expectedPlayers = FOOTBALL_FORMAT_PLAYER_COUNTS[input.matchFormat];
    const outfield = input.formation
      .split("-")
      .map(Number)
      .reduce((total, count) => total + count, 0);
    if (outfield !== expectedPlayers - 1)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["formation"],
        message: `Formation must contain ${expectedPlayers - 1} outfield players for ${expectedPlayers}v${expectedPlayers}`,
      });
    if (input.slots.length !== expectedPlayers)
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["slots"],
        message: `Formation must contain exactly ${expectedPlayers} starter slots for this match format`,
      });
  });

export type TeamGameFormationInput = z.infer<typeof teamGameFormationSchema>;

const unofficialGoals = z.number().int().min(0).max(99);
const unofficialRevision = z.number().int().min(0).max(2147483647);
export const teamGameUnofficialCommandSchema = z.discriminatedUnion("command", [
  z.object({
    command: z.literal("PROPOSE"),
    revision: unofficialRevision,
    home: unofficialGoals,
    away: unofficialGoals,
  }),
  z.object({ command: z.literal("CONFIRM"), revision: unofficialRevision }),
]);
export type TeamGameUnofficialCommand = z.infer<typeof teamGameUnofficialCommandSchema>;
export type TeamGameScore = { home: number; away: number };
export type TeamGameUnofficialState = {
  revision: number;
  score: TeamGameScore | null;
  confirmed: boolean;
  canPropose: boolean;
  canConfirm: boolean;
};

/** Public match facts only. Management, attendance and conversations use their owning routes. */
export type PublicTeamFixture = {
  id: string;
  kind: "challenge" | "tournament";
  gameId: string | null;
  tournament: { id: string; name: string; round: number } | null;
  home: { id: string; name: string; badgeUrl: string | null } | null;
  away: { id: string; name: string; badgeUrl: string | null } | null;
  format: z.infer<typeof footballFormatSchema>;
  startsAt: string | null;
  status:
    | "PENDING"
    | "ACCEPTED"
    | "DECLINED"
    | "SCHEDULING"
    | "CONFIRMED"
    | "COMPLETED"
    | "CANCELLED"
    | "ABANDONED";
  score: TeamGameScore | null;
  unofficialScore?: TeamGameScore | null;
  inProgress?: boolean;
  stream: ArenaStreamLink | null;
};

export type PublicTeamFixturePage = { items: PublicTeamFixture[]; nextCursor: string | null };

export const fixtureFiltersSchema = z.object({
  season: z.coerce.number().int().min(1900).max(9998).optional(),
  country: countryCodeSchema.optional(),
  format: footballFormatSchema.optional(),
  official: z.literal("true").optional(),
});

export type FixtureFilters = z.infer<typeof fixtureFiltersSchema> & { teamId?: string };

/** Seasons follow half-open UTC calendar-year bounds. */
export function fixtureSeasonBounds(season: number) {
  return { gte: new Date(Date.UTC(season, 0, 1)), lt: new Date(Date.UTC(season + 1, 0, 1)) };
}

export const publicTeamFixturesQuerySchema = fixtureFiltersSchema.extend({
  cursor: z.string().max(128).optional(),
  live: z.enum(["true"]).optional(),
});

export type TeamSeasonStatistics = {
  team: NonNullable<PublicTeamFixture["home"]>;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  lastFive: ("W" | "D" | "L")[];
};

export type ArenaTeamStanding = TeamSeasonStatistics & { rank: number };
