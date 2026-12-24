// What this does: decides whether a game-side formation may be saved or published.
// Key invariant: starters and bench are distinct current participants of the same game side;
// a published formation assigns every starter slot.
// Explicitly out of scope: persistence, authorization and the Team-wide default TeamLineup.
import type { TeamGameFormationInput } from "@hooma/contracts/team-games";
import { TeamError } from "./team-error.js";

export type GameFormationViolation =
  | "PARTICIPANT_NOT_ON_SIDE"
  | "PARTICIPANT_DUPLICATE"
  | "BENCH_OVERLAPS_STARTERS"
  | "PUBLISH_INCOMPLETE"
  | "FORMAT_MISMATCH";

export function validateGameFormation(
  input: TeamGameFormationInput,
  gameFormat: string,
  sideParticipantIds: ReadonlySet<string>,
): GameFormationViolation | null {
  if (input.matchFormat !== gameFormat) return "FORMAT_MISMATCH";
  const starters = input.slots
    .map((slot) => slot.participantId)
    .filter((id): id is string => Boolean(id));
  const everyone = [...starters, ...input.bench];
  if (everyone.some((id) => !sideParticipantIds.has(id))) return "PARTICIPANT_NOT_ON_SIDE";
  if (
    new Set(starters).size !== starters.length ||
    new Set(input.bench).size !== input.bench.length
  )
    return "PARTICIPANT_DUPLICATE";
  if (new Set(everyone).size !== everyone.length) return "BENCH_OVERLAPS_STARTERS";
  if (input.published && starters.length !== input.slots.length) return "PUBLISH_INCOMPLETE";
  return null;
}

export function gameFormationError(violation: GameFormationViolation): TeamError {
  return new TeamError(400, `TEAM_GAME_FORMATION_${violation}`, violationText(violation));
}

function violationText(violation: GameFormationViolation): string {
  switch (violation) {
    case "FORMAT_MISMATCH":
      return "Formation match format must equal the game's format";
    case "PARTICIPANT_NOT_ON_SIDE":
      return "Only this side's selected players can be placed in the formation";
    case "PARTICIPANT_DUPLICATE":
      return "A player cannot appear twice in the formation";
    case "BENCH_OVERLAPS_STARTERS":
      return "A player cannot be both a starter and on the bench";
    default:
      return "Assign every starter before publishing the formation";
  }
}
