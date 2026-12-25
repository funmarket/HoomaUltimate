export type ArenaChallengeErrorCode =
  | "ARENA_CHALLENGE_NOT_FOUND"
  | "ARENA_OPPONENT_UNAVAILABLE"
  | "ARENA_SPORT_MISSING"
  | "ARENA_ENROLLMENT_REQUIRED"
  | "ARENA_CHALLENGE_STATE_CONFLICT"
  | "ARENA_RESULT_ACTION_UNAVAILABLE"
  | "ARENA_CHALLENGE_IN_PAST"
  | "ARENA_RESULT_INVALID"
  | "ARENA_RIVALRY_NOT_AVAILABLE";

export class ArenaChallengeError extends Error {
  override readonly name = "ArenaChallengeError";

  constructor(
    readonly status: 400 | 404 | 409,
    readonly code: ArenaChallengeErrorCode,
    message: string,
  ) {
    super(message);
  }
}
