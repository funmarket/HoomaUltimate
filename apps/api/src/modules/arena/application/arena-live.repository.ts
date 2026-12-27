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
  finishedAt: Date | null;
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
  voteClosesAt: Date | null;
  voteSettledAt: Date | null;
  crowdWinnerUserId: string | null;
  votes: { challenger: number; challenged: number };
};

export type ArenaLiveNowRecord = {
  id: string;
  ruleSet: ArenaChallengeRuleSet;
  amount: number | null;
  challengerUserId: string;
  challengedUserId: string;
  challengerNickname: string | null;
  challengedNickname: string | null;
  voting: boolean;
};

export interface ArenaLiveRepository {
  findChallenge(challengeId: string): Promise<ArenaLiveChallengeRecord | null>;
  readBirthDate(userId: string): Promise<Date | null>;
  /** Public accepted challenges with a stream started since `since` and not finished. */
  listLive(since: Date): Promise<ArenaLiveNowRecord[]>;
  /**
   * One stream per athlete per challenge: a second save replaces the first. It also moves the
   * vote's closing time and announces a public challenge the first time somebody is live.
   */
  saveStream(challengeId: string, stream: ArenaStreamRecord): Promise<void>;
  deleteStream(challengeId: string, userId: string): Promise<void>;
}
