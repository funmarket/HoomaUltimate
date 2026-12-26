import type {
  ArenaChallengeRuleSet,
  ArenaChallengeStatus,
  ArenaChallengeVisibility,
} from "@hooma/contracts/arena";
import type { ArenaStreamProvider } from "@hooma/contracts/arena-live";

export type ArenaStreamRecord = {
  userId: string;
  provider: ArenaStreamProvider;
  ref: string;
  liveAt: Date | null;
};

export type ArenaLiveChallengeRecord = {
  id: string;
  ruleSet: ArenaChallengeRuleSet;
  amount: number | null;
  status: ArenaChallengeStatus;
  visibility: ArenaChallengeVisibility;
  challengerUserId: string;
  challengedUserId: string;
  challengerNickname: string | null;
  challengedNickname: string | null;
  streams: ArenaStreamRecord[];
};

export interface ArenaLiveRepository {
  findChallenge(challengeId: string): Promise<ArenaLiveChallengeRecord | null>;
  readBirthDate(userId: string): Promise<Date | null>;
  /** One stream per athlete per challenge: a second save replaces the first. */
  saveStream(challengeId: string, stream: ArenaStreamRecord): Promise<void>;
  deleteStream(challengeId: string, userId: string): Promise<void>;
}
