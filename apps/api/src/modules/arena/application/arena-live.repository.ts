import type {
  ArenaChallengeRuleSet,
  ArenaChallengeStatus,
  ArenaChallengeVisibility,
  ArenaDecider,
  ArenaResultResolution,
} from "@hooma/contracts/arena";
import type { ArenaStreamProvider } from "@hooma/contracts/arena-live";
import type { ArenaTally } from "@hooma/contracts/arena-vote";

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
  title: string | null;
  winRule: string | null;
  rules: string[];
  /** Members reported its name until it was hidden. */
  hiddenAt: Date | null;
  status: ArenaChallengeStatus;
  visibility: ArenaChallengeVisibility;
  decidedBy: ArenaDecider;
  startsAt: Date | null;
  challengerUserId: string;
  challengedUserId: string;
  streams: ArenaStreamRecord[];
  /** Athletes whose video members reported until it was hidden. */
  hiddenUserIds: readonly string[];
  voteClosesAt: Date | null;
  voteCount: number;
  /** Written once, when the vote is counted. */
  tally: ArenaTally | null;
  resolution: ArenaResultResolution | null;
  winnerUserId: string | null;
};

export type ArenaLiveNowRecord = {
  id: string;
  ruleSet: ArenaChallengeRuleSet;
  amount: number | null;
  title: string | null;
  winRule: string | null;
  rules: string[];
  challengerUserId: string;
  challengedUserId: string;
  voting: boolean;
};

export interface ArenaLiveRepository {
  findChallenge(challengeId: string): Promise<ArenaLiveChallengeRecord | null>;
  /** Public accepted challenges with a visible stream started since `since` and not finished. */
  listLive(since: Date): Promise<ArenaLiveNowRecord[]>;
  /**
   * One stream per athlete per challenge: a second save replaces the first. It also moves the
   * vote's closing time and announces the challenge the first time somebody is live. False when
   * the challenge was decided first.
   */
  saveStream(challengeId: string, stream: ArenaStreamRecord): Promise<boolean>;
  /** False once voting has started. */
  deleteStream(challengeId: string, userId: string): Promise<boolean>;
  /** One report per member and athlete, however often it is sent. */
  reportStream(challengeId: string, streamUserId: string, reporterUserId: string): Promise<void>;
}
