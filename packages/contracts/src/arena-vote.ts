import { z } from "zod";

export const arenaSideSchema = z.enum(["CHALLENGER", "CHALLENGED"]);
export type ArenaSide = z.infer<typeof arenaSideSchema>;

/** Fewer votes than this decide nothing. */
export const ARENA_MIN_VOTES = 3;

/** The side with more votes, or none when too few voted or they are level. */
export function crowdWinner(challenger: number, challenged: number): ArenaSide | null {
  if (challenger + challenged < ARENA_MIN_VOTES || challenger === challenged) return null;
  return challenger > challenged ? "CHALLENGER" : "CHALLENGED";
}

export const arenaVoteSchema = z.object({ choice: arenaSideSchema }).strict();

/** The signed-in member's own vote, and why they cannot vote when they cannot. */
export const arenaOwnVoteSchema = z
  .object({ choice: arenaSideSchema.nullable(), refusal: z.string().nullable() })
  .strict();
export type ArenaOwnVote = z.infer<typeof arenaOwnVoteSchema>;
