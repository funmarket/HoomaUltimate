import type { AthletesSport } from "@hooma/contracts/athletes";
import type {
  ArenaChallengeRuleSet,
  ArenaChallengeStatus,
  ArenaChallengeVisibility,
  ArenaResultProposalStatus,
  ArenaRivalrySummary,
} from "@hooma/contracts/arena";

export type ArenaChallengeProposalRecord = {
  id: string;
  revision: number;
  submittedByUserId: string;
  challengerScore: number;
  challengedScore: number;
  status: ArenaResultProposalStatus;
  respondedByUserId: string | null;
  createdAt: Date;
  respondedAt: Date | null;
};

export type ArenaChallengeRecord = {
  id: string;
  sport: AthletesSport;
  ruleSet: ArenaChallengeRuleSet;
  amount: number | null;
  startsAt: Date | null;
  place: string | null;
  challengerUserId: string;
  challengedUserId: string;
  status: ArenaChallengeStatus;
  visibility: ArenaChallengeVisibility;
  challengerNickname: string | null;
  challengedNickname: string | null;
  challengerEnrolled: boolean;
  challengedEnrolled: boolean;
  expiresAt: Date;
  respondedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  resultProposals: ArenaChallengeProposalRecord[];
};

export type ArenaChallengePageRecord = {
  items: ArenaChallengeRecord[];
  nextCursor: string | null;
};

export interface ArenaChallengeRepository {
  /** "SPORT_MISSING" speaks only of the challenger. Null covers every other reason. */
  createPending(input: {
    challengerUserId: string;
    challengedUserId: string;
    sport: AthletesSport;
    ruleSet: ArenaChallengeRuleSet;
    amount: number | null;
    visibility: ArenaChallengeVisibility;
    startsAt: Date | null;
    place: string | null;
    now: Date;
    expiresAt: Date;
  }): Promise<ArenaChallengeRecord | "SPORT_MISSING" | null>;
  /** The invited athlete closes the invitation and sends it back with another time or place. */
  counterPending(input: {
    challengeId: string;
    actorUserId: string;
    startsAt: Date | null;
    place: string | null;
    now: Date;
    expiresAt: Date;
  }): Promise<ArenaChallengeRecord | null>;
  listForUser(
    userId: string,
    cursor: string | undefined,
    now: Date,
  ): Promise<ArenaChallengePageRecord>;
  listHomeChallenges(userId: string, now: Date): Promise<ArenaChallengeRecord[]>;
  getForUser(challengeId: string, userId: string, now: Date): Promise<ArenaChallengeRecord | null>;
  getRivalrySummary(
    challengeId: string,
    userId: string,
    lowerWins: boolean,
  ): Promise<ArenaRivalrySummary | null>;
  transitionPending(input: {
    challengeId: string;
    actorUserId: string;
    action: "ACCEPT" | "DECLINE" | "CANCEL";
    /** Read when accepting: the challenge stays public only when this is PUBLIC too. */
    visibility: ArenaChallengeVisibility;
    now: Date;
  }): Promise<ArenaChallengeRecord | null>;
  /** One way, by either athlete, at any time. */
  makePrivate(challengeId: string, actorUserId: string): Promise<ArenaChallengeRecord | null>;
  submitResult(input: {
    challengeId: string;
    actorUserId: string;
    challengerScore: number;
    challengedScore: number;
    now: Date;
  }): Promise<ArenaChallengeRecord | null>;
  respondToResult(input: {
    challengeId: string;
    actorUserId: string;
    revision: number;
    action: "CONFIRM" | "DISPUTE";
    now: Date;
  }): Promise<ArenaChallengeRecord | null>;
}
