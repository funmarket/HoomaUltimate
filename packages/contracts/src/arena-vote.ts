import { z } from "zod";

export const arenaSideSchema = z.enum(["CHALLENGER", "CHALLENGED"]);
export type ArenaSide = z.infer<typeof arenaSideSchema>;

/** Fewer votes than this decide nothing. */
export const ARENA_MIN_VOTES = 3;

/** What a closed vote says: a side, a tie, or nothing because too few voted. */
export function crowdVerdict(challenger: number, challenged: number): ArenaSide | "TIE" | null {
  if (challenger + challenged < ARENA_MIN_VOTES) return null;
  if (challenger === challenged) return "TIE";
  return challenger > challenged ? "CHALLENGER" : "CHALLENGED";
}

/** Votes for each side. Nobody is told before the vote is over. */
export const arenaTallySchema = z
  .object({
    challenger: z.number().int().nonnegative(),
    challenged: z.number().int().nonnegative(),
  })
  .strict();
export type ArenaTally = z.infer<typeof arenaTallySchema>;

export const arenaVoteSchema = z.object({ choice: arenaSideSchema }).strict();

/** The signed-in member's own vote, and why they cannot vote when they cannot. */
export const arenaOwnVoteSchema = z
  .object({ choice: arenaSideSchema.nullable(), refusal: z.string().nullable() })
  .strict();
export type ArenaOwnVote = z.infer<typeof arenaOwnVoteSchema>;
