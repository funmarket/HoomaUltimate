import { ArenaChallengeError } from "./arena-challenge-error.js";

export const tooYoungForArena = () =>
  new ArenaChallengeError(403, "ARENA_UNDER_AGE", "HOOMA Arena is for athletes 16 and over.");
