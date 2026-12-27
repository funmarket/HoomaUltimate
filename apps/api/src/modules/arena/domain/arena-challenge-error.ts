export type ArenaChallengeErrorCode =
  | "ARENA_CHALLENGE_NOT_FOUND"
  | "ARENA_OPPONENT_UNAVAILABLE"
  | "ARENA_SPORT_MISSING"
  | "ARENA_ENROLLMENT_REQUIRED"
  | "ARENA_CHALLENGE_STATE_CONFLICT"
  | "ARENA_RESULT_ACTION_UNAVAILABLE"
  | "ARENA_CHALLENGE_IN_PAST"
  | "ARENA_RESULT_INVALID"
  | "ARENA_CHALLENGE_TIME_REQUIRED"
  | "ARENA_RIVALRY_NOT_AVAILABLE"
  | "ARENA_STREAM_LINK_INVALID"
  | "ARENA_LIVE_UNAVAILABLE"
  | "ARENA_VOTE_REFUSED";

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

export const liveIsForAdults = () =>
  new ArenaChallengeError(409, "ARENA_LIVE_UNAVAILABLE", "Live is for athletes 18 and over.");
