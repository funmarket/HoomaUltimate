import { ArenaChallengeError } from "./arena-challenge-error.js";

const OPEN_FOR_MS = 7 * 24 * 60 * 60 * 1000;

/** When and where, and until when somebody can say yes to it. */
export function arenaMeeting(
  { startsAt: time, place }: { startsAt: string | null; place: string | null },
  now: Date,
) {
  const startsAt = time ? new Date(time) : null;
  if (startsAt && startsAt <= now) {
    throw new ArenaChallengeError(
      400,
      "ARENA_CHALLENGE_IN_PAST",
      "Pick a time that has not passed",
    );
  }
  return {
    startsAt,
    place,
    now,
    // An invitation is worth nothing once its own time has passed.
    expiresAt: new Date(Math.min(now.getTime() + OPEN_FOR_MS, startsAt?.getTime() ?? Infinity)),
  };
}
