import { z } from "zod";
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
