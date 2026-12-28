import type { ArenaScores } from "@hooma/contracts/arena";
import type { ArenaChallengeRecord } from "./arena-challenge.repository.js";

type Attempt = { challengeId: string; actorUserId: string; now: Date };

/** Each returns null when that athlete cannot do it now. */
export interface ArenaResultRepository {
  /** The score one athlete writes. Written again by them, it replaces the first. */
  report(input: Attempt & { scores: ArenaScores }): Promise<ArenaChallengeRecord | null>;
  /** The other athlete confirms or refuses exactly that revision. */
  answer(
    input: Attempt & {
      revision: number;
      correct: boolean;
      /** Whether a refused score may be settled live; otherwise it is no result. */
      mayGoLive: boolean;
    },
  ): Promise<ArenaChallengeRecord | null>;
  /** Proposes when a refused score is settled live, in place of an earlier proposal. */
  proposeSettle(input: Attempt & { startsAt: Date }): Promise<ArenaChallengeRecord | null>;
  /** Agrees to exactly that time: the crowd then decides the same challenge. */
  acceptSettle(input: Attempt & { startsAt: Date }): Promise<ArenaChallengeRecord | null>;
  /** Either athlete ends a refused score without a result. */
  leave(input: Attempt): Promise<ArenaChallengeRecord | null>;
  /** A new time for an agreed challenge nobody has started on. */
  proposeTime(input: Attempt & { startsAt: Date }): Promise<ArenaChallengeRecord | null>;
  /** The other athlete agrees to exactly that time, or keeps the old one. */
  acceptTime(input: Attempt & { startsAt: Date }): Promise<ArenaChallengeRecord | null>;
  refuseTime(input: Attempt): Promise<ArenaChallengeRecord | null>;
}
