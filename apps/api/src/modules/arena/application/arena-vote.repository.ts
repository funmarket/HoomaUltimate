import type { ArenaChallengeStatus, ArenaChallengeVisibility } from "@hooma/contracts/arena";

export type ArenaVotingRecord = {
  status: ArenaChallengeStatus;
  visibility: ArenaChallengeVisibility;
  challengerUserId: string;
  challengedUserId: string;
  respondedAt: Date | null;
  voteClosesAt: Date | null;
};

export interface ArenaVoteRepository {
  findVoting(challengeId: string): Promise<ArenaVotingRecord | null>;
  readAccountCreatedAt(userId: string): Promise<Date | null>;
  findVote(challengeId: string, voterUserId: string): Promise<string | null>;
  /** False when voting closed before this vote could be written. */
  saveVote(
    challengeId: string,
    voterUserId: string,
    choiceUserId: string,
    now: Date,
  ): Promise<boolean>;
}
