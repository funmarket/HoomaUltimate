export type ArenaChallengeErrorCode =
  | "ARENA_CHALLENGE_NOT_FOUND"
  | "ARENA_ATHLETE_NOT_FOUND"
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
  | "ARENA_VOTE_REFUSED"
  | "ARENA_OPEN_UNAVAILABLE"
  | "ARENA_SOLO_UNAVAILABLE"
  | "ARENA_UNDER_AGE";

export class ArenaChallengeError extends Error {
  override readonly name = "ArenaChallengeError";

  constructor(
    readonly status: 400 | 403 | 404 | 409,
    readonly code: ArenaChallengeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export const joinArenaFirst = () =>
  new ArenaChallengeError(409, "ARENA_ENROLLMENT_REQUIRED", "Join Arena first.");

export const streamLinkInvalid = () =>
  new ArenaChallengeError(
    400,
    "ARENA_STREAM_LINK_INVALID",
    "Paste a YouTube video link, or a Twitch or Kick channel link.",
  );

export const liveIsForAdults = () =>
  new ArenaChallengeError(409, "ARENA_LIVE_UNAVAILABLE", "Live is for athletes 18 and over.");
